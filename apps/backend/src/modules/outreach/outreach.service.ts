import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { Lead } from '@/database/entities/lead.entity';
import { Message } from '@/database/entities/message.entity';
import { User } from '@/database/entities/user.entity';
import {
  DeliveryStatus,
  FollowUpStatus,
  FollowUpType,
  MessageStatusEntity,
  PipelineStatusEntity,
  TriggeredByEntity,
} from '@/database/entities/enums';
import { LeadsRepository } from '@/modules/leads/leads.repository';
import { PipelineService } from '@/modules/pipeline/pipeline.service';
import { checkEmailDeliverability } from '@/common/utils/email-deliverability.util';
import { EmailQuotaReservationService } from '@/modules/outreach/email-quota-reservation.service';
import {
  ProspectMailerService,
  RecipientUnsubscribedError,
  SendGridError,
} from '@/modules/outreach/prospect-mailer.service';

@Injectable()
export class OutreachService {
  private readonly logger = new Logger(OutreachService.name);

  constructor(
    @InjectRepository(OutreachEmail) private readonly outreachRepo: Repository<OutreachEmail>,
    @InjectRepository(FollowUp) private readonly followUpRepo: Repository<FollowUp>,
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    @InjectRepository(Message) private readonly messageRepo: Repository<Message>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly leadsRepo: LeadsRepository,
    private readonly pipelineService: PipelineService,
    private readonly quotaReservation: EmailQuotaReservationService,
    private readonly prospectMailer: ProspectMailerService,
  ) {}

  async sendEmail(userId: string, leadId: string, messageId: string): Promise<OutreachEmail> {
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) throw new NotFoundException('Lead introuvable');

    if (!lead.contactEmail) {
      throw new BadRequestException(
        "Ce lead n'a pas d'email de contact. Ajoutez-en un depuis la fiche lead avant d'envoyer.",
      );
    }

    // Validate email format + MX record before burning quota or hitting SendGrid
    await this.validateEmailDeliverability(lead.contactEmail);

    const user = await this.userRepo.findOne({ where: { id: userId } });

    const message = await this.messageRepo.findOne({ where: { id: messageId, leadId } });
    if (!message) throw new NotFoundException('Message introuvable');
    if (message.status !== MessageStatusEntity.DONE || !message.subject || !message.firstMessage) {
      throw new BadRequestException(
        "Ce message n'est pas prêt à être envoyé (génération en cours ou échouée).",
      );
    }

    // ── Réservation du quota + dédoublonnage (verrou advisory, transaction courte) ──
    // Contrairement à AuditsService.runAudit / MessagesService.generateMessage
    // (qui tiennent leur verrou pendant tout leur traitement, sûr car le vrai
    // appel PageSpeed/Claude a lieu de façon asynchrone dans un worker séparé),
    // l'envoi SMTP/SendGrid ci-dessous est SYNCHRONE dans cette requête (jusqu'à
    // 30s de timeout) — tenir un verrou ou une transaction pendant un appel
    // réseau externe aussi long bloquerait un slot de la pool de connexions DB
    // pendant toute sa durée, risque de saturation sous charge. On découple donc
    // la RÉSERVATION (rapide : comptage + INSERT PENDING, verrouillée) de
    // l'ENVOI lui-même (lent, hors verrou) — voir migration V27 pour le détail
    // du raisonnement et le nouveau statut FAILED. Primitives de verrou/comptage/
    // insertion partagées avec DirectProcessorService.processFollowUp depuis le
    // 30/08 (voir EmailQuotaReservationService) — même clé de verrou, donc un
    // envoi manuel et une relance automatique pour le même utilisateur se
    // sérialisent correctement l'un contre l'autre.
    const outreachEmail = await this.outreachRepo.manager.transaction(async (manager) => {
      await this.quotaReservation.acquireLock(manager, userId);

      if (user) {
        // Bornes de journée en heure de Paris (marché cible), pas en heure
        // locale du serveur — voir EmailQuotaReservationService.countTodayEmails.
        const emailsToday = await this.quotaReservation.countTodayEmails(manager, userId);

        if (emailsToday >= user.emailQuotaDaily) {
          throw new BadRequestException(
            `Quota journalier d'emails atteint (${user.emailQuotaDaily}/jour). Passez à un plan supérieur pour envoyer davantage.`,
          );
        }
      }

      // Guard against duplicate sends : re-cliquer "Envoyer" (double-clic, onglet
      // resté ouvert, retour navigateur) enverrait le même email au prospect ET
      // re-planifierait 3 relances supplémentaires (J+3/J+7/J+14 en double).
      // Scopé par leadId + type IS NULL (email initial), PAS par messageId :
      // "Régénérer les messages" après un envoi crée une toute nouvelle ligne
      // Message (id différent) — un check sur messageId seul laissait passer un
      // second "email 1" vers le même prospect (et re-planifiait 3 relances de
      // plus), même bug de fond que le double abonnement Stripe corrigé le 22/07.
      // Exclut les réservations FAILED : un envoi qui n'est jamais réellement
      // parti chez le prospect (échec SMTP/SendGrid) doit rester réessayable.
      const alreadySent = await manager.findOne(OutreachEmail, {
        where: { leadId, type: IsNull(), deliveryStatus: Not(DeliveryStatus.FAILED) },
        order: { sentAt: 'DESC' },
      });
      if (alreadySent) {
        const sentDate = alreadySent.sentAt
          ? new Date(alreadySent.sentAt).toLocaleDateString('fr-FR', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })
          : null;
        this.logger.warn(`Duplicate send blocked for message ${messageId} (lead ${leadId})`);
        throw new BadRequestException(
          sentDate
            ? `Cet email a déjà été envoyé le ${sentDate}. Les relances sont planifiées automatiquement — inutile de renvoyer.`
            : 'Cet email a déjà été envoyé. Les relances sont planifiées automatiquement — inutile de renvoyer.',
        );
      }

      return this.quotaReservation.insertReservation(
        manager,
        { leadId, messageId, subject: message.subject!, body: message.firstMessage!, type: null },
        "Un email initial vient d'être enregistré pour ce lead par une autre requête (double-clic ou onglet concurrent) — vérifiez l'historique d'envoi avant de renvoyer.",
      );
    });

    let providerMessageId: string | undefined;
    let provider: string;

    // L'envoi lui-même (garde de désinscription, pied de page, en-têtes
    // List-Unsubscribe, puis dispatch SMTP perso > SendGrid > simulation) est
    // délégué à ProspectMailerService — point de passage unique partagé avec
    // les relances automatiques (DirectProcessorService.processFollowUp).
    // Avant, ce bloc était une copie quasi identique de celui du worker : deux
    // dispatches indépendants qu'aucune règle transverse ne pouvait couvrir.
    //
    // Le try/catch a un double rôle : faire transiter la réservation créée
    // ci-dessus (delivery_status = PENDING) vers FAILED avant de laisser
    // remonter l'erreur — sans ça, la ligne PENDING resterait orpheline
    // jusqu'à sa péremption de 2 minutes (cf. migration V27), bloquant
    // silencieusement le bouton "Envoyer" de la page Messages (qui traite
    // toute ligne type IS NULL non-FAILED comme "déjà envoyé") — et traduire
    // les erreurs du mailer en messages utilisateur.
    try {
      const sent = await this.prospectMailer.send({
        user,
        to: lead.contactEmail,
        subject: message.subject!,
        body: message.firstMessage!,
      });
      providerMessageId = sent.providerMessageId;
      provider = sent.provider;
    } catch (err) {
      await this.quotaReservation.markFailed(outreachEmail);
      throw this.toUserFacingSendError(err);
    }

    // L'envoi a réussi : on FAIT ÉVOLUER la ligne réservée (PENDING → SENT)
    // au lieu d'en créer une nouvelle — c'est elle qui porte la contrainte
    // d'unicité anti-doublon (idx_outreach_emails_unique_initial_send).
    await this.quotaReservation.markSent(outreachEmail, providerMessageId, provider);

    await this.pipelineService.updateStatus(
      leadId,
      PipelineStatusEntity.SENT,
      TriggeredByEntity.SYSTEM,
      provider === 'smtp'
        ? 'Email envoyé via SMTP personnalisé'
        : provider === 'sendgrid'
        ? 'Email envoyé via SendGrid'
        : 'Email simulé (dev)',
    );

    await this.scheduleFollowUps(leadId, messageId);

    return outreachEmail;
  }

  async getEmailsForLead(userId: string, leadId: string): Promise<OutreachEmail[]> {
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) return [];
    return this.outreachRepo.find({
      where: { leadId },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Traduit les erreurs de ProspectMailerService en messages destinés à
   * l'utilisateur. Le mailer est partagé avec le worker de relances, qui n'a
   * pas d'interlocuteur humain : c'est donc ici, et pas dans le mailer, que
   * les erreurs prennent leur forme « écran ».
   */
  private toUserFacingSendError(err: unknown): unknown {
    if (err instanceof RecipientUnsubscribedError) {
      return new BadRequestException(err.message);
    }
    if (err instanceof SendGridError) {
      return new BadRequestException(err.message);
    }
    // Échec du transport SMTP personnalisé : l'utilisateur peut agir dessus,
    // on le renvoie vers ses Paramètres plutôt que de laisser fuir une erreur
    // technique nue (ancien comportement de la branche SMTP supprimée).
    if (err instanceof Error && !(err instanceof BadRequestException)) {
      return new BadRequestException(
        `L'envoi de l'email a échoué : ${err.message}. Si vous utilisez votre propre SMTP, vérifiez sa configuration dans les Paramètres.`,
      );
    }
    return err;
  }

  /**
   * Validate that an email address has a syntactically correct format AND
   * that the domain has at least one MX record, which rules out typos like
   * @gmaill.com or non-existent domains. This protects sender reputation
   * against hard bounces before we even hit SendGrid.
   * Logique partagée avec le worker de relances (voir email-deliverability.util.ts).
   */
  private async validateEmailDeliverability(email: string): Promise<void> {
    const result = await checkEmailDeliverability(email);
    if (!result.valid) {
      throw new BadRequestException(result.reason);
    }
  }

  private async scheduleFollowUps(leadId: string, messageId: string): Promise<void> {
    const now = new Date();
    const followUpDays = [
      { type: FollowUpType.FOLLOWUP_1, days: 3 },
      { type: FollowUpType.FOLLOWUP_2, days: 7 },
      { type: FollowUpType.FINAL, days: 14 },
    ];

    const followUps = followUpDays.map(({ type, days }) => {
      const scheduledAt = new Date(now);
      scheduledAt.setDate(scheduledAt.getDate() + days);
      return this.followUpRepo.create({
        leadId,
        messageId,
        type,
        scheduledAt,
        status: FollowUpStatus.SCHEDULED,
      });
    });

    await this.followUpRepo.save(followUps);
  }
}
