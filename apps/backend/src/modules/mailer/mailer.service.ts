import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '@/config/configuration';

export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface SendMailResult {
  /** true when the message was actually handed off to SendGrid, false when simulated (dev mode without credentials) or the provider call failed. */
  delivered: boolean;
  providerMessageId?: string;
}

/**
 * Thin wrapper around SendGrid's transactional email API with a graceful
 * "simulate in dev" fallback — mirrors the pattern used in OutreachService for
 * outbound prospecting emails so that account-related emails (password resets,
 * etc.) work the same way: they always succeed from the caller's point of view,
 * and either really send or log+continue depending on whether SENDGRID_API_KEY /
 * SENDGRID_FROM_EMAIL are configured.
 */
@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);

  constructor(private readonly config: ConfigService<AppConfig>) {}

  get isConfigured(): boolean {
    const sg = this.config.get('sendgrid', { infer: true });
    return !!(sg?.apiKey && sg.fromEmail);
  }

  async send(options: SendMailOptions): Promise<SendMailResult> {
    const sg = this.config.get('sendgrid', { infer: true });
    const hasConfig = !!(sg?.apiKey && sg.fromEmail);

    if (!hasConfig) {
      this.logger.warn('⚠️  SendGrid not configured — simulating email send (DEV mode)');
      this.logger.log(`📧 [SIMULATED] To: ${options.to} | Subject: ${options.subject}\n${options.text}`);
      return { delivered: false, providerMessageId: `sim-${Date.now()}` };
    }

    const payload = {
      personalizations: [{ to: [{ email: options.to }] }],
      from: { email: sg!.fromEmail },
      subject: options.subject,
      content: [
        { type: 'text/plain', value: options.text },
        ...(options.html ? [{ type: 'text/html', value: options.html }] : []),
      ],
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sg!.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        this.logger.error(`SendGrid error ${response.status}: ${body}`);
        return { delivered: false };
      }

      this.logger.log(`Email sent via SendGrid to ${options.to}`);
      return { delivered: true, providerMessageId: response.headers.get('x-message-id') ?? undefined };
    } catch (err) {
      this.logger.error(`SendGrid request failed: ${err instanceof Error ? err.message : String(err)}`);
      return { delivered: false };
    } finally {
      clearTimeout(timeout);
    }
  }
}
