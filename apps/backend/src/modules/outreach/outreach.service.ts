import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { promises as dns } from 'dns';
import * as nodemailer from 'nodemailer';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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

    // Enforce daily email quota
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (user) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);

      const emailsToday = await this.outreachRepo
        .createQueryBuilder('o')
        .innerJoin('o.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('o.sentAt >= :today', { today })
        .andWhere('o.sentAt < :tomorrow', { tomorrow })
        .getCount();

      if (emailsToday >= user.emailQuotaDaily) {
        throw new BadRequestException(
          `Quota journalier d'emails atteint (${user.emailQuotaDaily}/jour). Passez à un plan supérieur pour envoyer davantage.`,
        );
      }
    }

    const message = await this.messageRepo.findOne({ where: { id: messageId, leadId } });
    if (!message) throw new NotFoundException('Message introuvable');
    if (message.status !== MessageStatusEntity.DONE || !message.subject || !message.firstMessage) {
      throw new BadRequestException(
        "Ce message n'est pas prêt à être envoyé (génération en cours ou échouée).",
      );
    }

    // Guard against duplicate sends : re-cliquer "Envoyer" (double-clic, onglet
    // resté ouvert, retour navigateur) enverrait le même email au prospect ET
    // re-planifierait 3 relances supplémentaires (J+3/J+7/J+14 en double).
    const alreadySent = await this.outreachRepo.findOne({ where: { messageId } });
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

    // Determine the send strategy: custom SMTP > SendGrid > simulated
    const hasCustomSmtp = !!(user?.smtpHost && user?.smtpUser && user?.smtpPass);
    const sg = this.config.get('sendgrid', { infer: true });
    const hasSendGrid = !!(sg?.apiKey && sg.fromEmail);

    let providerMessageId: string | undefined;
    let provider: string;

    if (hasCustomSmtp) {
      // ── Custom SMTP (Starter+ feature) ────────────────────────────────────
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
      // ── SendGrid ──────────────────────────────────────────────────────────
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
      // ── Dev simulation ────────────────────────────────────────────────────
      this.logger.warn('⚠️  No email provider configured — simulating email send (DEV mode)');
      this.logger.log(
        `📧 [SIMULATED] To: ${lead.contactEmail} | Subject: ${message.subject} | Lead: ${lead.companyName}`,
      );
      providerMessageId = `sim-${Date.now()}`;
      provider = 'simulated';
    }

    const outreachEmail = this.outreachRepo.create({
      leadId,
      messageId,
      subject: message.subject,
      body: message.firstMessage,
      sentAt: new Date(),
      deliveryStatus: DeliveryStatus.SENT,
      providerMessageId,
      provider,
    });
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
   */
  private async validateEmailDeliverability(email: string): Promise<void> {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      throw new BadRequestException(
        `L'adresse email "${email}" est invalide. Vérifiez le format.`,
      );
    }

    const domain = email.split('@')[1].toLowerCase();

    try {
      const records = await dns.resolveMx(domain);
      if (!records || records.length === 0) {
        throw new BadRequestException(
          `Le domaine "${domain}" n'a pas d'enregistrement MX — cet email rebondirait. Vérifiez l'adresse.`,
        );
      }
    } catch (err: unknown) {
      // dns.resolveMx throws ENOTFOUND / ENODATA for non-existent domains
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'ESERVFAIL') {
        throw new BadRequestException(
          `Le domaine "${domain}" n'existe pas ou n'accepte pas d'emails. Vérifiez l'adresse de contact.`,
        );
      }
      // Re-throw if it's our own BadRequestException
      if (err instanceof BadRequestException) throw err;
      // For unexpected DNS errors (network timeout, etc.) we log and let through
      // to avoid blocking sends on infra issues
      this.logger.warn(`MX lookup failed for ${domain} (non-blocking): ${String(err)}`);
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
