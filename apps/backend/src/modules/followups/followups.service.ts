import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, QueryFailedError, Repository } from 'typeorm';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { User } from '@/database/entities/user.entity';
import {
  FollowUpStatus,
  PipelineStatusEntity,
  QueueStatus,
  WorkflowType,
} from '@/database/entities/enums';
import { getDayBoundaries } from '@/common/utils/timezone.util';

const TERMINAL_STATUSES: PipelineStatusEntity[] = [
  PipelineStatusEntity.REPLIED,
  PipelineStatusEntity.CALL_BOOKED,
  PipelineStatusEntity.PROPOSAL_SENT,
  PipelineStatusEntity.WON,
  PipelineStatusEntity.LOST,
];

@Injectable()
export class FollowupsService {
  private readonly logger = new Logger(FollowupsService.name);

  // L'onglet Historique n'a jamais eu de borne : chaque ouverture chargeait
  // TOUTES les relances SENT/SKIPPED/CANCELLED d'un compte, y compris celles
  // vieilles de plusieurs mois — ce nombre grossit indéfiniment sur un compte
  // actif de longue date. Bornée aux 200 plus récentes (déjà l'ordre de tri
  // utile pour cet onglet) — même principe que KANBAN_LEAD_LIMIT dans
  // pipeline.service.ts.
  private static readonly HISTORY_LIMIT = 200;

  constructor(
    @InjectRepository(FollowUp) private readonly followUpRepo: Repository<FollowUp>,
    @InjectRepository(WorkflowQueue) private readonly queueRepo: Repository<WorkflowQueue>,
    @InjectRepository(OutreachEmail) private readonly outreachRepo: Repository<OutreachEmail>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  /**
   * Un job d'envoi est-il déjà en file (PENDING/PROCESSING) pour cette relance ?
   * Sans ce guard, le cron des relances (15 min) ré-enqueue une relance encore
   * SCHEDULED tant que la workflow queue n'a pas fini de la traiter (5 items/30s) :
   * chaque tick créait un email en double vers le prospect. Un job FAILED/DEAD
   * ne compte pas — la relance redevient éligible au tick suivant (auto-retry).
   */
  private async hasLiveQueueJob(followUpId: string): Promise<boolean> {
    const count = await this.queueRepo
      .createQueryBuilder('wq')
      .where('wq.workflowType = :wt', { wt: WorkflowType.FOLLOWUP })
      .andWhere('wq.status IN (:...statuses)', {
        statuses: [QueueStatus.PENDING, QueueStatus.PROCESSING],
      })
      .andWhere("wq.payload ->> 'followUpId' = :fid", { fid: followUpId })
      .getCount();
    return count > 0;
  }

  async getFollowUps(
    userId: string,
    status?: FollowUpStatus,
    leadId?: string,
    due?: boolean,
    history?: boolean,
  ): Promise<FollowUp[]> {
    const qb = this.followUpRepo
      .createQueryBuilder('fu')
      .innerJoin('fu.lead', 'lead')
      .where('lead.userId = :userId', { userId });

    if (status) {
      qb.andWhere('fu.status = :status', { status });
    } else if (history) {
      // Pas de statut explicite : l'historique exclut les relances encore
      // planifiées (déjà affichées dans l'onglet "À venir").
      qb.andWhere('fu.status != :scheduled', { scheduled: FollowUpStatus.SCHEDULED });
    }
    if (leadId) {
      qb.andWhere('fu.leadId = :leadId', { leadId });
    }
    if (due) {
      qb.andWhere('fu.scheduledAt <= :now', { now: new Date() });
    }

    qb.leftJoinAndSelect('fu.lead', 'leadData');

    if (history) {
      // Plus récentes (exécutées ou ignorées) en premier, bornées — voir
      // HISTORY_LIMIT. COALESCE : une relance SKIPPED n'a pas d'executedAt.
      return qb
        .orderBy('COALESCE(fu.executedAt, fu.scheduledAt)', 'DESC')
        .take(FollowupsService.HISTORY_LIMIT)
        .getMany();
    }
    return qb.orderBy('fu.scheduledAt', 'ASC').getMany();
  }

  async getDueFollowUps(): Promise<FollowUp[]> {
    return this.followUpRepo.find({
      where: {
        status: FollowUpStatus.SCHEDULED,
        scheduledAt: LessThanOrEqual(new Date()),
      },
      relations: ['lead'],
    });
  }

  async processFollowUp(followUpId: string): Promise<void> {
    const followUp = await this.followUpRepo.findOne({
      where: { id: followUpId },
      relations: ['lead'],
    });

    if (!followUp || !followUp.lead) return;

    if (TERMINAL_STATUSES.includes(followUp.lead.pipelineStatus)) {
      followUp.status = FollowUpStatus.SKIPPED;
      // Affiché tel quel dans l'onglet Historique du centre de relances → FR
      followUp.skipReason = 'Le lead a répondu ou le dossier est clos';
      await this.followUpRepo.save(followUp);
      return;
    }

    // Anti-double-envoi : la relance reste SCHEDULED jusqu'à ce que le worker
    // l'envoie réellement — ne jamais empiler un deuxième job pour la même.
    if (await this.hasLiveQueueJob(followUpId)) {
      this.logger.warn(`Follow-up ${followUpId} already queued — skipping duplicate enqueue`);
      return;
    }

    const queueItem = this.queueRepo.create({
      workflowType: WorkflowType.FOLLOWUP,
      leadId: followUp.leadId,
      payload: {
        followUpId: followUp.id,
        type: followUp.type,
        leadId: followUp.leadId,
        messageId: followUp.messageId,
      },
      status: QueueStatus.PENDING,
    });
    try {
      await this.queueRepo.save(queueItem);
    } catch (err: unknown) {
      // Dernier rempart contre un double-enqueue concurrent (cf.
      // idx_workflow_queue_unique_live_followup, migration V24) : le check
      // hasLiveQueueJob() ci-dessus (SELECT puis décision) n'est pas atomique —
      // deux appels concurrents pour la même relance (double-clic "Envoyer",
      // ou le cron qui tombe pile au moment d'un envoi manuel) peuvent tous
      // les deux le franchir avant qu'aucun n'ait committé son INSERT. Si la
      // contrainte DB rejette CE job, c'est qu'un autre est déjà en vol pour
      // la même relance — exactement l'état qu'on voulait obtenir, donc pas
      // une erreur à remonter : on l'ignore comme le hasLiveQueueJob() ci-dessus.
      if (err instanceof QueryFailedError && (err.driverError as { code?: string })?.code === '23505') {
        this.logger.warn(
          `Concurrent enqueue race detected for follow-up ${followUpId} — another job is already live, skipping.`,
        );
        return;
      }
      throw err;
    }

    // Le pipeline n'avance PLUS ici. Cette méthode ne fait qu'empiler un job :
    // le worker qui le traite (DirectProcessorService.processFollowUp) a au
    // moins six sorties où l'email ne part jamais — lead sans email de contact,
    // message introuvable, domaine sans MX, corps de relance vide, quota
    // journalier atteint (relance simplement différée), échec SMTP/SendGrid
    // retenté puis abandonné. Avancer la carte à "Relance 1"/"Relance 2" dès
    // la mise en file affichait donc au commercial un lead relancé qui ne
    // l'avait pas été, sans aucun signal de rattrapage : il ne le rappelle
    // pas, et le lead meurt dans une colonne qui ment. C'est désormais l'envoi
    // effectif qui fait avancer le pipeline, comme pour l'email initial
    // (outreach.service.ts, updateStatus après markSent).
  }

  async cancelForLead(leadId: string): Promise<void> {
    await this.followUpRepo
      .createQueryBuilder()
      .update(FollowUp)
      .set({ status: FollowUpStatus.CANCELLED, skipReason: 'Annulée manuellement' })
      .where('leadId = :leadId AND status = :status', {
        leadId,
        status: FollowUpStatus.SCHEDULED,
      })
      .execute();
  }

  async cancel(userId: string, followUpId: string): Promise<FollowUp> {
    const followUp = await this.followUpRepo
      .createQueryBuilder('fu')
      .innerJoin('fu.lead', 'lead')
      .where('fu.id = :followUpId', { followUpId })
      .andWhere('lead.userId = :userId', { userId })
      .getOne();

    if (!followUp) {
      throw new NotFoundException('Relance introuvable.');
    }

    followUp.status = FollowUpStatus.CANCELLED;
    followUp.skipReason = 'Annulée par vous';
    return this.followUpRepo.save(followUp);
  }

  /**
   * Reporte une relance planifiée de N jours.
   * Base de calcul : la date planifiée si elle est future, sinon maintenant
   * (une relance en retard reportée de 3 jours part dans 3 jours, pas hier).
   */
  async reschedule(userId: string, followUpId: string, days: number): Promise<FollowUp> {
    const followUp = await this.followUpRepo
      .createQueryBuilder('fu')
      .innerJoin('fu.lead', 'lead')
      .where('fu.id = :followUpId', { followUpId })
      .andWhere('lead.userId = :userId', { userId })
      .getOne();

    if (!followUp) {
      throw new NotFoundException('Relance introuvable.');
    }
    if (followUp.status !== FollowUpStatus.SCHEDULED) {
      throw new BadRequestException(
        'Seule une relance planifiée peut être reportée.',
      );
    }

    const base = Math.max(new Date(followUp.scheduledAt).getTime(), Date.now());
    followUp.scheduledAt = new Date(base + days * 86_400_000);
    return this.followUpRepo.save(followUp);
  }

  async sendNow(userId: string, followUpId: string): Promise<void> {
    const followUp = await this.followUpRepo
      .createQueryBuilder('fu')
      .innerJoin('fu.lead', 'lead')
      .where('fu.id = :followUpId', { followUpId })
      .andWhere('lead.userId = :userId', { userId })
      .getOne();

    if (!followUp) {
      throw new NotFoundException('Relance introuvable.');
    }
    // Une relance déjà envoyée/annulée/skippée ne doit pas être re-queuée
    // (UI restée ouverte dans un autre onglet, double clic…) : cela créerait
    // un job d'envoi en double vers le prospect.
    if (followUp.status !== FollowUpStatus.SCHEDULED) {
      throw new BadRequestException(
        'Cette relance ne peut plus être envoyée (déjà envoyée, annulée ou ignorée).',
      );
    }

    // Une relance déjà en file d'envoi (clic précédent, cron passé juste avant)
    // ne doit pas créer un deuxième job — le prospect recevrait deux emails.
    if (await this.hasLiveQueueJob(followUpId)) {
      throw new BadRequestException(
        "Cette relance est déjà en cours d'envoi — elle partira dans quelques instants.",
      );
    }

    // Quota email : l'envoi manuel consomme un vrai email — même règle que
    // l'email initial ET que les relances automatiques planifiées (voir
    // direct-processor.service.ts::processFollowUp, qui applique désormais
    // la même vérification côté worker).
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (user) {
      // Bornes de journée en heure de Paris — voir timezone.util.ts.
      const { start: today, end: tomorrow } = getDayBoundaries();

      const emailsToday = await this.outreachRepo
        .createQueryBuilder('o')
        .innerJoin('o.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('o.sentAt >= :today', { today })
        .andWhere('o.sentAt < :tomorrow', { tomorrow })
        .getCount();

      if (emailsToday >= user.emailQuotaDaily) {
        throw new BadRequestException(
          `Quota journalier d'emails atteint (${user.emailQuotaDaily}/jour). La relance restera planifiée — passez à un plan supérieur ou réessayez demain.`,
        );
      }
    }

    await this.processFollowUp(followUpId);
  }
}
