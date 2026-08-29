import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, IsNull, Not, QueryFailedError, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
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
import { AppConfig } from '@/config/configuration';
import { PipelineService } from '@/modules/pipeline/pipeline.service';
import { checkEmailDeliverability } from '@/common/utils/email-deliverability.util';
import { getDayBoundaries } from '@/common/utils/timezone.util';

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
    private readonly config: ConfigService<AppConfig>,
    private readonly pipelineService: PipelineService,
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
    // du raisonnement et le nouveau statut FAILED.
    const outreachEmail = await this.outreachRepo.manager.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${userId}:email-quota`]);

      if (user) {
        // Bornes de journée en heure de Paris (marché cible), pas en heure
        // locale du serveur — sinon un serveur en UTC réinitialiserait le
        // quota à 1h/2h du matin heure française au lieu de minuit.
        const { start: today, end: tomorrow } = getDayBoundaries();

        // Compte à la fois (a) les emails réellement envoyés aujourd'hui
        // (sent_at, comme avant) ET (b) toute réservation PENDING en cours
        // depuis moins de 2 minutes (large marge au-dessus des 30s de timeout
        // SMTP/SendGrid) — sans (b), N requêtes concurrentes visant N leads
        // DIFFÉRENTS liraient toutes le même compteur "envoyés aujourd'hui"
        // avant qu'aucune n'ait committé sa réservation, et pourraient donc
        // TOUTES dépasser le quota journalier (exactement le bug laissé en
        // suspens le 31/07). Fenêtre de 2 minutes plutôt qu'un état PENDING
        // sans limite de temps : borne le pire cas (process tué en plein envoi,
        // ligne PENDING orpheline) à 2 minutes de slot "gelé" au lieu d'un
        // blocage définitif jusqu'au lendemain.
        const emailsToday = await manager
          .createQueryBuilder(OutreachEmail, 'o')
          .innerJoin('o.lead', 'l')
          .where('l.userId = :userId', { userId })
          .andWhere(
            new Brackets((qb) => {
              qb.where(
                'o.deliveryStatus IN (:...sentStatuses) AND o.sentAt >= :today AND o.sentAt < :tomorrow',
                { sentStatuses: [DeliveryStatus.SENT, DeliveryStatus.OPENED, DeliveryStatus.REPLIED, DeliveryStatus.BOUNCED], today, tomorrow },
              ).orWhere("o.deliveryStatus = 'PENDING' AND o.createdAt >= NOW() - INTERVAL '2 minutes'");
            }),
          )
          .getCount();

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

      const reserved = manager.create(OutreachEmail, {
        leadId,
        messageId,
        subject: message.subject!,
        body: message.firstMessage!,
        sentAt: null,
        deliveryStatus: DeliveryStatus.PENDING,
      });
      try {
        await manager.save(reserved);
      } catch (err: unknown) {
        // Dernier rempart contre un double envoi concurrent malgré le verrou
        // ci-dessus (idx_outreach_emails_unique_initial_send, migration V22/V27) —
        // même logique défensive que partout ailleurs dans ce fichier.
        if (err instanceof QueryFailedError && (err.driverError as { code?: string })?.code === '23505') {
          this.logger.error(
            `Duplicate outreach email reservation detected at DB level for lead ${leadId} despite the advisory lock.`,
          );
          throw new BadRequestException(
            "Un email initial vient d'être enregistré pour ce lead par une autre requête (double-clic ou onglet concurrent) — vérifiez l'historique d'envoi avant de renvoyer.",
          );
        }
        throw err;
      }
      return reserved;
    });

    // Determine the send strategy: custom SMTP > SendGrid > simulated
    const hasCustomSmtp = !!(user?.smtpHost && user?.smtpUser && user?.smtpPass);
    const sg = this.config.get('sendgrid', { infer: true });
    const hasSendGrid = !!(sg?.apiKey && sg.fromEmail);

    let providerMessageId: string | undefined;
    let provider: string;

    // Le bloc d'envoi lui-même est entouré d'un try/catch dont le seul rôle
    // est de faire transiter la réservation créée ci-dessus (delivery_status
    // = PENDING) vers FAILED avant de laisser remonter l'erreur d'origine
    // (déjà un BadRequestException bien formé dans chaque branche ci-dessous,
    // inchangé pour l'utilisateur) — sans ça, la ligne PENDING resterait
    // orpheline jusqu'à sa péremption de 2 minutes (cf. migration V27),
    // bloquant silencieusement le bouton "Envoyer" de la page Messages
    // (qui traite toute ligne type IS NULL non-FAILED comme "déjà envoyé").
    try {
      if (hasCustomSmtp) {
        // ── Custom SMTP (Starter+ feature) ────────────────────────────────
        this.logger.log(`Sending via custom SMTP (${user!.smtpHost}) for user ${userId}`);
        const transport = nodemailer.createTransport({
          host: user!.smtpHost!,
          port: user!.smtpPort ?? 587,
          secure: (user!.smtpPort ?? 587) === 465,
          auth: {
            user: user!.smtpUser!,
            pass: user!.smtpPass!,
          },
          connectionTimeout: 20_000,
          greetingTimeout: 15_000,
          socketTimeout: 30_000,
        });

        const fromAddress = user!.smtpFrom ?? user!.smtpUser!;

        try {
          const info = await transport.sendMail({
            from: fromAddress,
            to: lead.contactEmail,
            subject: message.subject,
            text: message.firstMessage,
          });
          providerMessageId = info.messageId;
          this.logger.log(`Email sent via custom SMTP to ${lead.contactEmail} — messageId: ${info.messageId}`);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.error(`Custom SMTP send failed: ${msg}`);
          throw new BadRequestException(
            `L'envoi via votre SMTP a échoué : ${msg}. Vérifiez votre configuration SMTP dans les Paramètres.`,
          );
        } finally {
          transport.close();
        }
        provider = 'smtp';
      } else if (hasSendGrid) {
        // ── SendGrid ──────────────────────────────────────────────────────
        const payload = {
          personalizations: [{ to: [{ email: lead.contactEmail }] }],
          from: { email: sg!.fromEmail },
          subject: message.subject,
          content: [{ type: 'text/plain', value: message.firstMessage }],
        };

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30_000);
        let response: Response;
        try {
          response = await fetch('https://api.sendgrid.com/v3/mail/send', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${sg!.apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timeout);
        }

        if (!response.ok) {
          const body = await response.text().catch(() => '');
          this.logger.error(`SendGrid error ${response.status}: ${body}`);
          throw new BadRequestException(`Erreur SendGrid (${response.status}) : ${body || 'envoi échoué'}`);
        }

        providerMessageId = response.headers.get('x-message-id') ?? undefined;
        this.logger.log(`Email sent via SendGrid to ${lead.contactEmail}`);
        provider = 'sendgrid';
      } else {
        // ── Dev simulation ──────────────────────────────────────────────────
        this.logger.warn('⚠️  No email provider configured — simulating email send (DEV mode)');
        this.logger.log(
          `📧 [SIMULATED] To: ${lead.contactEmail} | Subject: ${message.subject} | Lead: ${lead.companyName}`,
        );
        providerMessageId = `sim-${Date.now()}`;
        provider = 'simulated';
      }
    } catch (err) {
      await this.outreachRepo.update(outreachEmail.id, { deliveryStatus: DeliveryStatus.FAILED });
      throw err;
    }

    // L'envoi a réussi : on FAIT ÉVOLUER la ligne réservée (PENDING → SENT)
    // au lieu d'en créer une nouvelle — c'est elle qui porte la contrainte
    // d'unicité anti-doublon (idx_outreach_emails_unique_initial_send).
    outreachEmail.sentAt = new Date();
    outreachEmail.deliveryStatus = DeliveryStatus.SENT;
    outreachEmail.providerMessageId = providerMessageId ?? null;
    outreachEmail.provider = provider;
    await this.outreachRepo.save(outreachEmail);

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
