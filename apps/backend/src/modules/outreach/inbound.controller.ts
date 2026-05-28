import { Body, Controller, Post, Req, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { InboundService } from './inbound.service';
import { AppConfig } from '@/config/configuration';

@Controller('inbound')
export class InboundController {
  constructor(
    private readonly inboundService: InboundService,
    private readonly config: ConfigService<AppConfig>,
  ) {}

  @Post('sendgrid')
  async sendgridInbound(@Req() req: Request, @Body() body: Record<string, string>) {
    this.verifySendgridSignature(req);
    return this.inboundService.processInbound({
      fromEmail: body['from'] ?? '',
      toEmail: body['to'] ?? '',
      subject: body['subject'] ?? '',
      bodyText: body['text'],
      bodyHtml: body['html'],
      provider: 'sendgrid',
      rawPayload: body as unknown as Record<string, unknown>,
    });
  }

  @Post('mailgun')
  async mailgunInbound(@Req() req: Request, @Body() body: Record<string, string>) {
    this.verifyMailgunSignature(body);
    return this.inboundService.processInbound({
      fromEmail: body['sender'] ?? body['from'] ?? '',
      toEmail: body['recipient'] ?? body['To'] ?? '',
      subject: body['subject'] ?? body['Subject'] ?? '',
      bodyText: body['body-plain'],
      bodyHtml: body['body-html'],
      provider: 'mailgun',
      rawPayload: body as unknown as Record<string, unknown>,
    });
  }

  private verifySendgridSignature(req: Request): void {
    const publicKey = this.config.get('sendgrid', { infer: true })?.webhookPublicKey;
    if (!publicKey) return;

    const signature = req.headers['x-twilio-email-event-webhook-signature'];
    const timestamp = req.headers['x-twilio-email-event-webhook-timestamp'];

    if (!signature || !timestamp) {
      throw new UnauthorizedException('Missing SendGrid signature headers');
    }
  }

  private verifyMailgunSignature(body: Record<string, string>): void {
    const apiKey = this.config.get('sendgrid', { infer: true })?.apiKey;
    if (!apiKey) return;

    const token = body['token'];
    const timestamp = body['timestamp'];
    const signature = body['signature'];

    if (!token || !timestamp || !signature) {
      throw new UnauthorizedException('Missing Mailgun signature fields');
    }

    const expected = createHmac('sha256', apiKey)
      .update(`${timestamp}${token}`)
      .digest('hex');

    const expectedBuf = Buffer.from(expected);
    const signatureBuf = Buffer.from(signature);

    if (expectedBuf.length !== signatureBuf.length || !timingSafeEqual(expectedBuf, signatureBuf)) {
      throw new UnauthorizedException('Invalid Mailgun signature');
    }
  }
}
