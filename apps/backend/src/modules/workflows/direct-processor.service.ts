import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { Audit } from '@/database/entities/audit.entity';
import { Message } from '@/database/entities/message.entity';
import { Lead } from '@/database/entities/lead.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { User } from '@/database/entities/user.entity';
import {
  AuditStatusEntity,
  DeliveryStatus,
  FollowUpStatus,
  FollowUpType,
  MessageStatusEntity,
  PipelineStatusEntity,
  ToneEntity,
  TriggeredByEntity,
} from '@/database/entities/enums';
import { PipelineService } from '@/modules/pipeline/pipeline.service';
import { RealtimeBroadcastService } from '@/modules/pipeline/realtime-broadcast.service';
import { AppConfig } from '@/config/configuration';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { checkEmailDeliverability } from '@/common/utils/email-deliverability.util';
import { EmailQuotaReservationService } from '@/modules/outreach/email-quota-reservation.service';
import {
  FOLLOW_UP_PIPELINE_NOTE,
  FOLLOW_UP_PIPELINE_STATUS,
} from '@/modules/followups/follow-up-pipeline-status';
import {
  ClaudeResponseTruncatedError,
  extractJsonObject,
  retryTokenBudget,
  normalizeAuditResult,
  normalizeMessageResult,
} from './claude-output.parser';

interface ClaudeMessage {
  content: Array<{ type: string; text: string }>;
  stop_reason?: string | null;
}

/**
 * Budgets de sortie par type d'appel. `max_tokens` est un plafond, pas un
 * forfait : la facturation porte sur les tokens réellement produits, donc un
 * plafond large ne coûte rien de plus tant que les réponses restent normales.
 * À l'inverse, un plafond trop bas tronque le JSON en plein milieu et fait
 * échouer le job après avoir déjà payé l'appel — le pire des deux mondes.
 */
const MAX_TOKENS_AUDIT = 4000;
const MAX_TOKENS_MESSAGE = 3000;

@Injectable()
export class DirectProcessorService {
  private readonly logger = new Logger(DirectProcessorService.name);

  constructor(
    @InjectRepository(Audit) private readonly auditRepo: Repository<Audit>,
    @InjectRepository(Message) private readonly messageRepo: Repository<Message>,
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    @InjectRepository(FollowUp) private readonly followUpRepo: Repository<FollowUp>,
    @InjectRepository(OutreachEmail) private readonly outreachEmailRepo: Repository<OutreachEmail>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly pipelineService: PipelineService,
    private readonly realtime: RealtimeBroadcastService,
    private readonly config: ConfigService<AppConfig>,
    private readonly quotaReservation: EmailQuotaReservationService,
  ) {}

  private async callClaude(prompt: string, maxTokens: number): Promise<string> {
    const claudeApiKey = this.config.get('claude', { infer: true })?.apiKey;
    if (!claudeApiKey) throw new Error('CLAUDE_API_KEY not configured');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120_000);

    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': claudeApiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: maxTokens,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`Claude API error ${res.status}: ${txt}`);
      }

      const data = (await res.json()) as ClaudeMessage;

      // Une réponse tronquée est un JSON coupé en plein milieu : sans ce test
      // elle remonterait comme une vague « réponse IA illisible ». On la
      // distingue pour que la cause apparaisse telle quelle dans `lastError`
      // côté UI — et parce que la tentative suivante repart avec un budget
      // doublé (`retryTokenBudget`), donc le retry a une chance d'aboutir.
      if (data.stop_reason === 'max_tokens') {
        throw new ClaudeResponseTruncatedError(
          `Réponse IA tronquée : plafond de ${maxTokens} tokens atteint`,
        );
      }

      return data.content?.[0]?.text ?? '';
    } finally {
      clearTimeout(timeout);
    }
  }

  async processAudit(item: WorkflowQueue): Promise<void> {
    const { auditId, leadId, website } = item.payload as {
      auditId: string;
      leadId: string;
      website: string;
    };

    const audit = await this.auditRepo.findOne({ where: { id: auditId } });
    if (!audit) throw new Error(`Audit ${auditId} not found`);

    audit.status = AuditStatusEntity.IN_PROGRESS;
    await this.auditRepo.save(audit);

    // 1. Fetch homepage HTML (best-effort)
    let textContent = '';
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 15_000);
      const pageRes = await fetch(website.startsWith('http') ? website : `https://${website}`, {
        signal: controller.signal,
      });
      clearTimeout(t);
      const html = await pageRes.text();
      textContent = html
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .substring(0, 3000);
    } catch (e) {
      this.logger.warn(`Could not fetch ${website}: ${String(e)}`);
    }

    // 2. PageSpeed API (best-effort)
    let pagespeedScore = 0;
    let lcp = 'N/A';
    let tbt = 'N/A';
    let cls = 'N/A';
    try {
      const pagespeedApiKey = this.config.get('pagespeed', { infer: true })?.apiKey ?? '';
      const psUrl = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(website)}&strategy=mobile${pagespeedApiKey ? `&key=${pagespeedApiKey}` : ''}`;
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 30_000);
      const psRes = await fetch(psUrl, { signal: controller.signal });
      clearTimeout(t);
      if (psRes.ok) {
        const ps = (await psRes.json()) as Record<string, unknown>;
        const lr = (ps.lighthouseResult as Record<string, unknown>) ?? {};
        const psAudits = (lr.audits as Record<string, Record<string, unknown>>) ?? {};
        const cats = (lr.categories as Record<string, Record<string, unknown>>) ?? {};
        pagespeedScore = Math.round(((cats.performance?.score as number) ?? 0) * 100);
        lcp = (psAudits['largest-contentful-paint']?.displayValue as string) ?? 'N/A';
        tbt = (psAudits['total-blocking-time']?.displayValue as string) ?? 'N/A';
        cls = (psAudits['cumulative-layout-shift']?.displayValue as string) ?? 'N/A';
      }
    } catch (e) {
      this.logger.warn(`PageSpeed API failed: ${String(e)}`);
    }

    // 3. Call Claude
    // IMPORTANT : le produit est 100 % francophone — le rapport (summary, issues,
    // quickWins) est affiché dans l'app ET dans le rapport public partagé au
    // prospect, et le salesAngle est inséré dans les emails de prospection.
    // Tout le contenu rédactionnel doit donc être généré en français.
    const prompt = `Analyze this website for SEO issues and opportunities.

Website: ${website}
PageSpeed Score: ${pagespeedScore}/100
LCP: ${lcp}, TBT: ${tbt}, CLS: ${cls}

Page content snippet:
${textContent || '(could not fetch page content)'}

CRITICAL: Write ALL user-facing text (titles, descriptions, recommendations, salesAngle, summary) in FRENCH. The report is shown to French-speaking business owners. Keep the JSON keys and enum values (category, severity, impact, effort) in English exactly as specified.

Return ONLY a JSON object with this exact structure (no markdown, no code fences, pure JSON):
{"seoScore": <number 0-100>,"issues": [{"category": "Performance|Content|Technical|UX","severity": "critical|warning|info","title": "string (French)","description": "string (French)","recommendation": "string (French)"}],"quickWins": [{"title": "string (French)","impact": "high|medium|low","effort": "easy|moderate|hard","description": "string (French)"}],"salesAngle": "string - one compelling sentence in French for an outreach email","summary": "string - 2-3 sentence executive summary in French"}`;

    const raw = await this.callClaude(prompt, retryTokenBudget(MAX_TOKENS_AUDIT, item.attempts));
    this.logger.debug(`Claude raw response (audit): ${raw.substring(0, 200)}`);
    // Une réponse inexploitable lève InvalidClaudeOutputError → le job passe en
    // échec et la file le retente avec backoff (workflows.scheduler.ts), au lieu
    // de persister un audit vide marqué DONE. Voir claude-output.parser.ts.
    const result = normalizeAuditResult(extractJsonObject(raw), pagespeedScore);

    audit.status = AuditStatusEntity.DONE;
    audit.seoScore = result.seoScore;
    audit.issues = result.issues;
    audit.quickWins = result.quickWins;
    audit.salesAngle = result.salesAngle;
    audit.summary = result.summary;
    audit.generatedAt = new Date();
    await this.auditRepo.save(audit);

    // Canal scopé par utilisateur (jamais de canal global : fuite trans-tenant).
    // Le canal par lead reste non scopé : l'id du lead est un UUID connu du seul
    // propriétaire et le payload ne contient que ce même id.
    const auditLead = await this.leadRepo.findOne({ where: { id: leadId } });
    if (auditLead) {
      void this.realtime.broadcast(`user:${auditLead.userId}:audit-updates`, 'update', {
        id: audit.id,
        status: 'DONE',
        lead_id: leadId,
      });
    }
    void this.realtime.broadcast(`audits:${leadId}`, 'update', { leadId });

    await this.pipelineService.updateStatus(
      leadId,
      PipelineStatusEntity.AUDIT_READY,
      TriggeredByEntity.WORKFLOW,
      'Audit terminé',
    );

    this.logger.log(`Audit ${auditId} completed, SEO score: ${audit.seoScore}`);
  }

  async processMessage(item: WorkflowQueue): Promise<void> {
    const { messageId, leadId, auditId, tone } = item.payload as {
      messageId: string;
      leadId: string;
      auditId?: string;
      tone?: string;
    };

    const message = await this.messageRepo.findOne({ where: { id: messageId } });
    if (!message) throw new Error(`Message ${messageId} not found`);

    const lead = await this.leadRepo.findOne({ where: { id: leadId } });
    const companyName = lead?.companyName ?? 'the company';
    const website = lead?.website ?? '';
    const niche = lead?.niche ?? 'digital business';
    const contactName = lead?.contactName ?? '';

    // Defense in depth : messages.service.ts::generateMessage valide déjà que
    // auditId appartient à ce leadId avant d'enqueuer — mais le payload de la
    // queue est une donnée non fiable en soi (aucune requête DB n'a jamais
    // vérifié qu'il n'a pas été altéré entre l'enqueue et le traitement).
    // Sans le filtre `leadId` ici, un audit d'un autre lead (ou d'un autre
    // compte) chargé par erreur ferait fuiter son `salesAngle` (argumentaire
    // commercial confidentiel) dans la séquence générée pour CE lead.
    const audit = auditId
      ? await this.auditRepo.findOne({ where: { id: auditId, leadId } })
      : await this.auditRepo.findOne({
          where: { leadId, status: AuditStatusEntity.DONE },
          order: { createdAt: 'DESC' },
        });

    const salesAngle = audit?.salesAngle ?? '';
    const seoScore = audit?.seoScore ?? null;

    // IMPORTANT : ces emails partent vers des PME francophones (plombiers,
    // dentistes, restaurants…) — la séquence complète doit être en français.
    const prompt = `Generate a 4-part email outreach sequence for an SEO agency contacting ${companyName}.

Company: ${companyName}
Website: ${website}
Niche: ${niche}
${contactName ? `Contact: ${contactName}` : ''}
Tone: ${tone ?? 'PROFESSIONAL'}
${salesAngle ? `SEO Sales Angle: ${salesAngle}` : ''}
${seoScore !== null ? `SEO Score: ${seoScore}/100` : ''}

CRITICAL: Write the ENTIRE sequence (subject and all 4 emails) in FRENCH — the recipients are French-speaking small business owners. Use "vous" (formal address). Keep the JSON keys in English exactly as specified.

Return ONLY a JSON object (no markdown, no code fences):
{"subject": "string (French)","firstMessage": "string - personalized cold email in French (150-200 words)","followUp1": "string - follow-up in French after 3 days (80-100 words)","followUp2": "string - follow-up in French after 7 days (60-80 words)","finalFollowUp": "string - final follow-up in French after 14 days (50-70 words)"}`;

    const raw = await this.callClaude(prompt, retryTokenBudget(MAX_TOKENS_MESSAGE, item.attempts));
    this.logger.debug(`Claude raw response (message): ${raw.substring(0, 200)}`);
    // Premier email vide ou JSON illisible → InvalidClaudeOutputError → retry
    // par la file plutôt qu'un message DONE sans contenu (voir claude-output.parser.ts).
    const result = normalizeMessageResult(extractJsonObject(raw));

    message.tone = (tone as ToneEntity) ?? ToneEntity.PROFESSIONAL;
    message.status = MessageStatusEntity.DONE;
    message.subject = result.subject;
    message.firstMessage = result.firstMessage;
    message.followUp1 = result.followUp1;
    message.followUp2 = result.followUp2;
    message.finalFollowUp = result.finalFollowUp;
    await this.messageRepo.save(message);

    await this.pipelineService.updateStatus(
      leadId,
      PipelineStatusEntity.MESSAGE_READY,
      TriggeredByEntity.WORKFLOW,
      'Message généré',
    );

    this.logger.log(`Message generated for lead ${leadId} (${companyName})`);
  }

  async processFollowUp(item: WorkflowQueue): Promise<void> {
    const { followUpId, type, leadId, messageId } = item.payload as {
      followUpId: string;
      type: FollowUpType;
      leadId: string;
      messageId: string | null;
    };

    const followUp = await this.followUpRepo.findOne({ where: { id: followUpId } });
    if (!followUp) return;

    // Idempotence : si la relance n'est plus SCHEDULED (déjà envoyée par un job
    // en double, ou annulée par l'utilisateur pendant que le job attendait en
    // file), ne surtout pas envoyer — le prospect recevrait un email en trop.
    if (followUp.status !== FollowUpStatus.SCHEDULED) {
      this.logger.warn(
        `Follow-up ${followUpId} is ${followUp.status} (not SCHEDULED) — skipping send`,
      );
      return;
    }

    const lead = await this.leadRepo.findOne({ where: { id: leadId } });
    if (!lead?.contactEmail || !messageId) {
      followUp.status = FollowUpStatus.SKIPPED;
      // Affiché tel quel dans l'onglet Historique du centre de relances → FR
      followUp.skipReason = !lead?.contactEmail
        ? 'Aucun email de contact sur le lead'
        : 'Aucun message lié à cette relance';
      await this.followUpRepo.save(followUp);
      return;
    }

    const message = await this.messageRepo.findOne({ where: { id: messageId } });
    if (!message) {
      followUp.status = FollowUpStatus.SKIPPED;
      followUp.skipReason = 'Message introuvable';
      await this.followUpRepo.save(followUp);
      return;
    }

    // Même garde-fou que l'email initial (outreach.service.ts) : sans elle,
    // une relance J+3/J+7/J+14 partait vers n'importe quel domaine — y compris
    // une faute de frappe ou un domaine inexistant — sans jamais être vérifiée,
    // au risque d'un hard bounce (réputation d'expéditeur irréversible). Ignorée
    // (pas d'exception) : c'est un worker automatique, pas une action utilisateur.
    const deliverability = await checkEmailDeliverability(lead.contactEmail);
    if (!deliverability.valid) {
      followUp.status = FollowUpStatus.SKIPPED;
      followUp.skipReason = deliverability.reason ?? 'Adresse email invalide — relance non envoyée';
      await this.followUpRepo.save(followUp);
      this.logger.warn(
        `Follow-up ${followUpId} skipped for lead ${leadId} — deliverability check failed: ${deliverability.reason}`,
      );
      return;
    }

    const bodyByType: Record<FollowUpType, string> = {
      [FollowUpType.FOLLOWUP_1]: message.followUp1 ?? '',
      [FollowUpType.FOLLOWUP_2]: message.followUp2 ?? '',
      [FollowUpType.FINAL]: message.finalFollowUp ?? '',
    };
    const body = bodyByType[type] ?? '';
    const subject = `Re: ${message.subject}`;

    // Garde défensive : un corps vide (édition manuelle vidée par erreur puis
    // sauvegardée, ou une régénération partiellement échouée) ne doit jamais
    // partir chez le prospect — ce worker automatique n'a personne pour s'en
    // rendre compte avant l'envoi, contrairement à l'écran Messages qui bloque
    // désormais la sauvegarde d'un champ vide (messages.service.ts::updateMessage).
    if (!body.trim()) {
      followUp.status = FollowUpStatus.SKIPPED;
      followUp.skipReason = 'Contenu de la relance vide — relance non envoyée';
      await this.followUpRepo.save(followUp);
      this.logger.warn(`Follow-up ${followUpId} skipped for lead ${leadId} — empty body`);
      return;
    }

    // Même stratégie d'envoi que l'email initial (outreach.service) :
    // SMTP personnalisé de l'utilisateur > SendGrid global > simulation dev.
    // Avant ce correctif, les relances ignoraient le SMTP perso : un utilisateur
    // Starter+ sans SendGrid global voyait ses relances "envoyées" (SENT en base)
    // alors qu'elles étaient simulées — jamais délivrées au prospect.
    const user = await this.userRepo.findOne({ where: { id: lead.userId } });
    const hasCustomSmtp = !!(user?.smtpHost && user?.smtpUser && user?.smtpPass);
    const sg = this.config.get('sendgrid', { infer: true });
    const hasSendGrid = !!(sg?.apiKey && sg.fromEmail);

    // Quota journalier d'emails : l'envoi initial (outreach.service.ts) et
    // l'envoi manuel de relance (followups.service.ts::sendNow) vérifient déjà
    // emailQuotaDaily avant d'envoyer ; ce worker automatique (J+3/J+7/J+14)
    // applique désormais la MÊME réservation verrouillée que l'envoi initial
    // (EmailQuotaReservationService, même clé de verrou par utilisateur) au
    // lieu d'un simple SELECT non verrouillé — sans quoi une relance
    // automatique et un envoi manuel concurrents pour le même utilisateur
    // pouvaient tous deux lire le compteur "envoyés aujourd'hui" avant que
    // l'un des deux ait committé sa réservation, dépassant collectivement le
    // quota (le worker manquait aussi les réservations PENDING fraîches de
    // l'email initial). Voir migration V27 pour le détail du raisonnement.
    //
    // Contrairement au corps vide ci-dessus (config cassée, définitive), un
    // quota atteint est TRANSITOIRE — il se réinitialise le lendemain. On ne
    // marque donc PAS la relance SKIPPED (état terminal, jamais reconsidéré) :
    // on la laisse SCHEDULED et on retourne simplement sans envoyer. Le tick
    // suivant du scheduler (15 min, cf. `hasLiveQueueJob`/`getDueFollowUps`
    // dans followups.service.ts) la retrouvera toujours SCHEDULED et la
    // ré-enqueuera automatiquement — elle partira dès que le quota du jour le
    // permet, sans intervention. Le badge "en retard" du Centre de relances
    // (déjà basé sur `scheduledAt`) rend ce délai visible entre-temps.
    let outreachEmail: OutreachEmail | null = null;
    if (user) {
      outreachEmail = await this.outreachEmailRepo.manager.transaction(async (manager) => {
        await this.quotaReservation.acquireLock(manager, user.id);
        const emailsToday = await this.quotaReservation.countTodayEmails(manager, user.id);
        if (emailsToday >= user.emailQuotaDaily) {
          return null;
        }
        return this.quotaReservation.insertReservation(
          manager,
          { leadId, messageId, subject, body, type },
          "Une relance vient déjà d'être réservée pour ce lead par une autre requête concurrente — vérifiez l'historique d'envoi.",
        );
      });

      if (!outreachEmail) {
        this.logger.warn(
          `Follow-up ${followUpId} deferred (not sent, stays SCHEDULED) for lead ${leadId} — daily email quota reached for user ${user.id}, will retry on next scheduler tick`,
        );
        return;
      }
    }

    let providerMessageId: string | undefined;
    let provider: string;

    // Comme pour l'email initial (outreach.service.ts), tout échec d'envoi
    // fait transiter la réservation PENDING vers FAILED avant de laisser
    // remonter l'erreur — sinon la ligne resterait orpheline jusqu'à sa
    // péremption de 2 minutes, gelant inutilement un slot de quota.
    try {
      if (hasCustomSmtp) {
        const transport = nodemailer.createTransport({
          host: user!.smtpHost!,
          port: user!.smtpPort ?? 587,
          secure: (user!.smtpPort ?? 587) === 465,
          auth: { user: user!.smtpUser!, pass: user!.smtpPass! },
          connectionTimeout: 20_000,
          greetingTimeout: 15_000,
          socketTimeout: 30_000,
        });
        try {
          const info = await transport.sendMail({
            from: user!.smtpFrom ?? user!.smtpUser!,
            to: lead.contactEmail,
            subject,
            text: body,
          });
          providerMessageId = info.messageId;
        } finally {
          transport.close();
        }
        provider = 'smtp';
        this.logger.log(`Follow-up sent via custom SMTP to ${lead.contactEmail}`);
      } else if (hasSendGrid) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30_000);
        try {
          const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${sg!.apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              personalizations: [{ to: [{ email: lead.contactEmail }] }],
              from: { email: sg!.fromEmail },
              subject,
              content: [{ type: 'text/plain', value: body }],
            }),
            signal: controller.signal,
          });
          if (!response.ok) {
            const errText = await response.text().catch(() => '');
            throw new Error(`SendGrid error ${response.status}: ${errText}`);
          }
          providerMessageId = response.headers.get('x-message-id') ?? undefined;
        } finally {
          clearTimeout(timeout);
        }
        provider = 'sendgrid';
      } else {
        this.logger.warn(`No email provider configured — simulating follow-up send to ${lead.contactEmail}`);
        providerMessageId = `sim-${Date.now()}`;
        provider = 'simulated';
      }
    } catch (err) {
      if (outreachEmail) {
        await this.quotaReservation.markFailed(outreachEmail);
      }
      throw err;
    }

    if (outreachEmail) {
      // Fait évoluer la réservation PENDING vers SENT (cas normal).
      await this.quotaReservation.markSent(outreachEmail, providerMessageId, provider);
    } else {
      // Cas résiduel : lead.userId ne pointe vers aucun utilisateur existant
      // (incohérence de données) — aucune réservation n'a pu être créée plus
      // haut faute de quota à vérifier. On garde l'ancien comportement
      // (création directe de la ligne SENT) plutôt que de bloquer l'envoi.
      const created = this.outreachEmailRepo.create({
        leadId,
        messageId,
        type,
        subject,
        body,
        sentAt: new Date(),
        deliveryStatus: DeliveryStatus.SENT,
        providerMessageId,
        provider,
      });
      await this.outreachEmailRepo.save(created);
    }

    followUp.status = FollowUpStatus.SENT;
    followUp.executedAt = new Date();
    await this.followUpRepo.save(followUp);

    // Le pipeline avance ICI, et seulement ici — après un envoi réellement
    // parti (même règle que l'email initial dans outreach.service.ts). Avant,
    // c'était `FollowupsService.processFollowUp` qui l'avançait au moment de
    // mettre le job en file : toutes les sorties SKIPPED/différées ci-dessus
    // laissaient une carte en colonne "Relance 1"/"Relance 2" alors qu'aucun
    // email n'était parti.
    //
    // Placé après le save de la relance : si cet appel échoue, la file retente
    // le job, l'idempotence en tête de méthode voit `status !== SCHEDULED` et
    // ressort sans réenvoyer d'email. Le pire cas est donc un lead resté en
    // colonne "Envoyé" — visiblement en retard — jamais un double envoi.
    // `updateStatus` ne fait pas régresser un lead sur une transition
    // automatique : un prospect qui a répondu entre-temps reste en REPLIED.
    await this.pipelineService.updateStatus(
      leadId,
      FOLLOW_UP_PIPELINE_STATUS[type],
      TriggeredByEntity.WORKFLOW,
      FOLLOW_UP_PIPELINE_NOTE[type],
    );

    this.logger.log(`Follow-up ${type} sent for lead ${leadId} (${lead.companyName})`);
  }
}
