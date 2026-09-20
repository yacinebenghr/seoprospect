import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { User } from '@/database/entities/user.entity';
import { AppConfig } from '@/config/configuration';
import { UnsubscribeService } from '@/modules/unsubscribe/unsubscribe.service';
import { PUBLIC_ROUTES, buildPublicUrl } from '@/common/utils/public-url.util';

export interface ProspectEmail {
  /** Propriétaire du lead — porte le SMTP éventuel ET le périmètre de désinscription. */
  user: User | null;
  to: string;
  subject: string;
  body: string;
}

export interface ProspectSendResult {
  providerMessageId?: string;
  provider: 'smtp' | 'sendgrid' | 'simulated';
}

/**
 * Levée quand le destinataire s'est désinscrit de cet expéditeur. Volontairement
 * une classe dédiée et non un BadRequestException : les deux appelants doivent
 * la distinguer d'un échec d'envoi (SMTP injoignable, quota SendGrid…). Un
 * échec se réessaie, une désinscription jamais.
 */
export class RecipientUnsubscribedError extends Error {
  constructor(public readonly email: string) {
    super(
      `Ce prospect s'est désinscrit de vos emails — plus aucun message ne peut lui être envoyé.`,
    );
    this.name = 'RecipientUnsubscribedError';
  }
}

/**
 * ⚑ POINT DE PASSAGE UNIQUE de tous les emails de PROSPECTION.
 *
 * Avant ce service, le dispatch (SMTP perso > SendGrid > simulation) existait en
 * DEUX copies quasi identiques : OutreachService.sendEmail pour l'email initial,
 * DirectProcessorService.processFollowUp pour les relances J+3/J+7/J+14. La
 * duplication n'était pas qu'inesthétique — elle rendait impossible toute règle
 * transverse sur les envois. La preuve : la note de session du 18/09 désignait
 * `OutreachService.sendEmail` comme « point de passage unique des envois » pour
 * y placer la garde de désinscription. C'était faux, et une garde posée là
 * n'aurait protégé que l'email initial en laissant partir les trois relances —
 * exactement les envois qu'un prospect cherche à faire cesser.
 *
 * Tout ce qui doit valoir pour CHAQUE email au prospect vit donc ici :
 *   1. la garde de désinscription (refus pur et simple) ;
 *   2. le pied de corps : lien de désinscription + politique de confidentialité ;
 *   3. les en-têtes `List-Unsubscribe` / `List-Unsubscribe-Post`.
 *
 * ⚠️ Ne jamais réintroduire d'appel `sendMail`/SendGrid vers un prospect en
 * dehors de ce service : ce serait un envoi sans garde ni désinscription.
 * Les emails de COMPTE (réinitialisation de mot de passe, etc.) ne passent pas
 * par ici — ils relèvent de MailerService : ce sont des messages transactionnels
 * attendus par un utilisateur inscrit, dont on ne se désinscrit pas.
 */
@Injectable()
export class ProspectMailerService {
  private readonly logger = new Logger(ProspectMailerService.name);

  constructor(
    private readonly config: ConfigService<AppConfig>,
    private readonly unsubscribeService: UnsubscribeService,
  ) {}

  /**
   * @throws RecipientUnsubscribedError si le destinataire s'est désinscrit.
   * @throws Error/BadRequestException remontée telle quelle en cas d'échec du
   *         fournisseur — l'appelant reste responsable de sa réservation de
   *         quota (markFailed).
   */
  async send(email: ProspectEmail): Promise<ProspectSendResult> {
    const { user, to, subject } = email;

    // ── 1. La garde ──────────────────────────────────────────────────────────
    // Sans `user`, aucun périmètre de désinscription n'est déterminable (cas
    // résiduel d'un lead dont le propriétaire n'existe plus, déjà traité comme
    // une incohérence de données par l'appelant). On n'invente pas un envoi
    // « libre » : sans expéditeur identifiable, on ne peut ni vérifier une
    // désinscription ni offrir un lien pour s'en créer une — donc on n'envoie pas.
    if (!user) {
      throw new Error(
        `Impossible d'envoyer à ${to} : le propriétaire du lead est introuvable, le périmètre de désinscription ne peut pas être déterminé.`,
      );
    }

    if (await this.unsubscribeService.isUnsubscribed(user.id, to)) {
      this.logger.warn(`Send blocked — ${to} is unsubscribed from user ${user.id}`);
      throw new RecipientUnsubscribedError(to);
    }

    // ── 2. Lien de désinscription, stable d'un email à l'autre ───────────────
    const recipient = await this.unsubscribeService.issueToken(user.id, to);
    const unsubscribeUrl = this.unsubscribeService.buildUnsubscribeUrl(recipient.unsubscribeToken);
    const privacyUrl = buildPublicUrl(this.config, PUBLIC_ROUTES.privacyPolicy);
    const body = appendUnsubscribeFooter(email.body, unsubscribeUrl, privacyUrl);

    // ── 3. En-têtes standards ────────────────────────────────────────────────
    // `List-Unsubscribe` donne au client mail son propre bouton « Se
    // désinscrire », à côté de « Spam » — c'est précisément ce qui détourne le
    // destinataire du signalement qui brûle le domaine. `List-Unsubscribe-Post`
    // active la désinscription en un clic (RFC 8058), exigée depuis 2024 par
    // Gmail et Yahoo pour les expéditeurs de volume ; elle suppose que l'URL
    // réponde en POST sans confirmation — c'est le rôle de
    // POST /unsubscribe/:token (voir UnsubscribeController).
    const headers: Record<string, string> = {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };

    // ── 4. Dispatch : SMTP perso > SendGrid global > simulation dev ──────────
    const hasCustomSmtp = !!(user.smtpHost && user.smtpUser && user.smtpPass);
    const sg = this.config.get('sendgrid', { infer: true });
    const hasSendGrid = !!(sg?.apiKey && sg.fromEmail);

    if (hasCustomSmtp) {
      const transport = nodemailer.createTransport({
        host: user.smtpHost!,
        port: user.smtpPort ?? 587,
        secure: (user.smtpPort ?? 587) === 465,
        auth: { user: user.smtpUser!, pass: user.smtpPass! },
        connectionTimeout: 20_000,
        greetingTimeout: 15_000,
        socketTimeout: 30_000,
      });

      try {
        const info = await transport.sendMail({
          from: user.smtpFrom ?? user.smtpUser!,
          to,
          subject,
          text: body,
          headers,
        });
        this.logger.log(`Email sent via custom SMTP to ${to} — messageId: ${info.messageId}`);
        return { providerMessageId: info.messageId, provider: 'smtp' };
      } finally {
        transport.close();
      }
    }

    if (hasSendGrid) {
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
          body: JSON.stringify({
            personalizations: [{ to: [{ email: to }] }],
            from: { email: sg!.fromEmail },
            subject,
            content: [{ type: 'text/plain', value: body }],
            headers,
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        this.logger.error(`SendGrid error ${response.status}: ${errBody}`);
        throw new SendGridError(response.status, errBody);
      }

      this.logger.log(`Email sent via SendGrid to ${to}`);
      return {
        providerMessageId: response.headers.get('x-message-id') ?? undefined,
        provider: 'sendgrid',
      };
    }

    this.logger.warn('⚠️  No email provider configured — simulating email send (DEV mode)');
    this.logger.log(`📧 [SIMULATED] To: ${to} | Subject: ${subject}`);
    return { providerMessageId: `sim-${Date.now()}`, provider: 'simulated' };
  }
}

/** Échec côté SendGrid, traduit en message utilisateur par chaque appelant. */
export class SendGridError extends Error {
  constructor(public readonly status: number, public readonly body: string) {
    super(`Erreur SendGrid (${status}) : ${body || 'envoi échoué'}`);
    this.name = 'SendGridError';
  }
}

/**
 * Pied de page de désinscription. Séparé du corps par une ligne de tirets :
 * c'est la convention que les clients mail (et les humains) reconnaissent comme
 * « ceci n'est plus le message ».
 *
 * Exporté pour être testé directement — c'est la partie du dispositif que le
 * prospect lit réellement, et la seule qui reste s'il utilise un client sans
 * support de `List-Unsubscribe`.
 *
 * L'ordre des deux liens n'est pas indifférent : la désinscription vient en
 * premier, parce que c'est ce que cherche quelqu'un qui descend jusqu'ici. Le
 * lien de confidentialité suit, sur sa propre ligne — il répond à la question
 * « d'où sortez-vous mon adresse ? », que la page de désinscription seule ne
 * traite pas, et son absence était le reproche récurrent fait aux emails de
 * prospection à froid.
 */
export function appendUnsubscribeFooter(
  body: string,
  unsubscribeUrl: string,
  privacyUrl: string,
): string {
  // `trimEnd` : les messages générés par Claude finissent souvent par un ou
  // plusieurs sauts de ligne, qui produiraient un pied de page flottant loin
  // sous la signature.
  return (
    `${body.trimEnd()}\n\n` +
    `--\n` +
    `Vous ne souhaitez plus recevoir d'emails de notre part ?\n` +
    `Désinscription en un clic : ${unsubscribeUrl}\n` +
    `Traitement de vos données : ${privacyUrl}`
  );
}
