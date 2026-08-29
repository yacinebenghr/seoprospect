import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Message } from '@/database/entities/message.entity';
import { MessageTemplate } from '@/database/entities/message-template.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { User } from '@/database/entities/user.entity';
import { Audit } from '@/database/entities/audit.entity';
import { MessageStatusEntity, QueueStatus, WorkflowType } from '@/database/entities/enums';
import { LeadsRepository } from '@/modules/leads/leads.repository';
import { GenerateMessageDto, SaveTemplateDto } from './dto/message.dto';
import { getDayBoundaries } from '@/common/utils/timezone.util';

@Injectable()
export class MessagesService {
  constructor(
    @InjectRepository(Message) private readonly messageRepo: Repository<Message>,
    @InjectRepository(MessageTemplate) private readonly templateRepo: Repository<MessageTemplate>,
    @InjectRepository(WorkflowQueue) private readonly queueRepo: Repository<WorkflowQueue>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Audit) private readonly auditRepo: Repository<Audit>,
    private readonly leadsRepo: LeadsRepository,
  ) {}

  async generateMessage(
    userId: string,
    dto: GenerateMessageDto,
  ): Promise<{ queued: boolean; messageId: string }> {
    const lead = await this.leadsRepo.findByIdAndUserId(dto.leadId, userId);
    if (!lead) {
      throw new NotFoundException('Lead introuvable.');
    }

    // IDOR : dto.auditId est fourni par le client sans autre validation que
    // @IsUUID() — sans ce contrôle, un utilisateur authentifié pouvait passer
    // l'UUID de l'audit D'UN AUTRE COMPTE (récupérable via un lien de partage
    // public /audits/public/:token, qui expose l'id interne réel) et faire
    // injecter le `salesAngle` (argumentaire commercial confidentiel de cette
    // agence, jamais censé sortir du compte propriétaire) et le `seoScore`
    // de cet audit étranger dans le prompt Claude générant SA propre séquence
    // d'emails — fuite du positionnement commercial d'un client payant vers
    // un concurrent utilisant le même SaaS multi-tenant.
    if (dto.auditId) {
      const audit = await this.auditRepo.findOne({ where: { id: dto.auditId, leadId: dto.leadId } });
      if (!audit) {
        throw new NotFoundException('Audit introuvable pour ce lead.');
      }
    }

    const user = await this.userRepo.findOne({ where: { id: userId } });

    // Anti-double-enqueue + quota journalier, sérialisés par utilisateur via un
    // verrou advisory Postgres (portée transaction) — même raisonnement que
    // AuditsService.runAudit : le check `alreadyPending` protège UN lead donné
    // (déjà couvert par idx_messages_unique_pending_per_lead, V26), mais rien
    // n'empêchait N requêtes concurrentes visant N leads DIFFÉRENTS de toutes
    // lire le même compteur "avant" avant qu'aucune n'ait committé son INSERT,
    // et donc de toutes dépasser le quota journalier de générations (chacune
    // un appel Claude payant). Sûr ici (contrairement à l'envoi d'email) car
    // l'appel Claude, lent, a lieu de façon asynchrone dans le worker séparé —
    // jamais pendant que ce verrou est tenu.
    const message = await this.messageRepo.manager.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${userId}:message-quota`]);

      const alreadyPending = await manager.findOne(Message, {
        where: { leadId: dto.leadId, status: MessageStatusEntity.PENDING },
      });
      if (alreadyPending) {
        throw new BadRequestException(
          'Une génération de messages est déjà en cours pour ce lead — elle sera prête dans quelques secondes.',
        );
      }

      // Quota journalier de générations : chaque génération est un appel à
      // l'API Claude (coûteux). Plafond = emailQuotaDaily du plan — on ne peut
      // pas utilement générer plus de séquences par jour qu'on ne peut envoyer
      // d'emails (il n'existe pas de messageQuotaDaily dédié en base).
      if (user) {
        // Bornes de journée en heure de Paris — voir timezone.util.ts.
        const { start: today, end: tomorrow } = getDayBoundaries();

        const generationsToday = await manager
          .createQueryBuilder(Message, 'm')
          .innerJoin('m.lead', 'l')
          .where('l.userId = :userId', { userId })
          .andWhere('m.generatedAt >= :today', { today })
          .andWhere('m.generatedAt < :tomorrow', { tomorrow })
          .getCount();

        if (generationsToday >= user.emailQuotaDaily) {
          throw new BadRequestException(
            `Quota journalier de générations de messages atteint (${user.emailQuotaDaily}/jour). Passez à un plan supérieur pour générer davantage de séquences.`,
          );
        }
      }

      // Pre-create a PENDING row so the frontend has something to poll/observe
      // from the start, and so a failure has somewhere to record itself instead
      // of silently leaving no trace (mirrors how runAudit pre-creates the Audit row).
      const newMessage = manager.create(Message, {
        leadId: dto.leadId,
        auditId: dto.auditId ?? null,
        tone: dto.tone,
        status: MessageStatusEntity.PENDING,
      });
      try {
        await manager.save(newMessage);
      } catch (err) {
        // Dernier rempart DB (idx_messages_unique_pending_per_lead, migration V26),
        // même famille que le garde équivalent sur les audits ci-dessus : le check
        // `alreadyPending` (SELECT puis décision) n'est pas atomique — deux
        // requêtes concurrentes pour ce lead peuvent toutes deux le franchir avant
        // qu'aucune n'ait committé, doublant un appel Claude payant.
        if (err instanceof QueryFailedError && (err.driverError as { code?: string })?.code === '23505') {
          throw new BadRequestException(
            'Une génération de messages est déjà en cours pour ce lead — elle sera prête dans quelques secondes.',
          );
        }
        throw err;
      }
      return newMessage;
    });

    const queueItem = this.queueRepo.create({
      workflowType: WorkflowType.MESSAGE,
      leadId: dto.leadId,
      payload: {
        messageId: message.id,
        leadId: dto.leadId,
        auditId: dto.auditId ?? null,
        tone: dto.tone,
      },
      status: QueueStatus.PENDING,
    });
    await this.queueRepo.save(queueItem);

    return { queued: true, messageId: message.id };
  }

  async getMessageById(userId: string, messageId: string): Promise<Message> {
    const message = await this.messageRepo
      .createQueryBuilder('message')
      .innerJoin('message.lead', 'lead')
      .where('message.id = :messageId', { messageId })
      .andWhere('lead.userId = :userId', { userId })
      .getOne();

    if (!message) {
      throw new NotFoundException('Message introuvable.');
    }
    return message;
  }

  async getMessagesForLead(userId: string, leadId: string): Promise<Message[]> {
    // Verify lead belongs to user
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) return [];
    return this.messageRepo.find({
      where: { leadId },
      order: { generatedAt: 'DESC' },
    });
  }

  async getLatestMessageForLead(leadId: string): Promise<Message | null> {
    return this.messageRepo.findOne({
      where: { leadId },
      order: { generatedAt: 'DESC' },
    });
  }

  async updateMessage(
    userId: string,
    messageId: string,
    patch: { subject?: string; firstMessage?: string; followUp1?: string; followUp2?: string; finalFollowUp?: string },
  ): Promise<Message> {
    const message = await this.messageRepo
      .createQueryBuilder('m')
      .innerJoin('m.lead', 'l')
      .where('m.id = :messageId', { messageId })
      .andWhere('l.userId = :userId', { userId })
      .getOne();

    if (!message) throw new NotFoundException('Message introuvable.');

    // Un message encore en génération va être écrasé par le worker dans
    // quelques secondes — accepter l'édition perdrait silencieusement le
    // travail de l'utilisateur.
    if (message.status === MessageStatusEntity.PENDING) {
      throw new BadRequestException(
        'La génération de ce message est en cours — attendez quelques secondes avant de le modifier.',
      );
    }

    // Un objet ou un corps vide ferait échouer l'envoi plus tard avec un
    // message confus — ou pire pour les relances : `processFollowUp` (worker
    // automatique, sans repasser par cet écran) enverrait un corps vide chez
    // le prospect des jours plus tard sans que personne ne s'en aperçoive.
    // On bloque donc ici, à la source, avec la vraie cause.
    if (patch.subject !== undefined && patch.subject.trim().length === 0) {
      throw new BadRequestException("L'objet de l'email ne peut pas être vide.");
    }
    const bodyFieldLabels = {
      firstMessage: "Le contenu de l'email 1",
      followUp1: 'Le contenu de la relance 1',
      followUp2: 'Le contenu de la relance 2',
      finalFollowUp: 'Le contenu de la relance finale',
    } as const;
    for (const [field, label] of Object.entries(bodyFieldLabels) as [keyof typeof bodyFieldLabels, string][]) {
      const value = patch[field];
      if (value !== undefined && value.trim().length === 0) {
        throw new BadRequestException(`${label} ne peut pas être vide.`);
      }
    }

    Object.assign(message, patch);
    return this.messageRepo.save(message);
  }

  async saveMessage(data: Partial<Message>): Promise<Message> {
    const message = this.messageRepo.create(data);
    return this.messageRepo.save(message);
  }

  async saveTemplate(userId: string, dto: SaveTemplateDto): Promise<MessageTemplate> {
    const template = this.templateRepo.create({
      userId,
      name: dto.name,
      tone: dto.tone ?? null,
      subject: dto.subject ?? null,
      firstMessage: dto.firstMessage ?? null,
      followUp1: dto.followUp1 ?? null,
      followUp2: dto.followUp2 ?? null,
      finalFollowUp: dto.finalFollowUp ?? null,
    });
    return this.templateRepo.save(template);
  }

  async getTemplates(userId: string): Promise<MessageTemplate[]> {
    return this.templateRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  async deleteTemplate(userId: string, templateId: string): Promise<void> {
    const result = await this.templateRepo.delete({ id: templateId, userId });
    if (!result.affected) {
      throw new NotFoundException('Template introuvable');
    }
  }
}
