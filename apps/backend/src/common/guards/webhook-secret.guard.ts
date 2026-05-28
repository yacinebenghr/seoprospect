import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { AppConfig } from '@/config/configuration';

@Injectable()
export class WebhookSecretGuard implements CanActivate {
  constructor(private readonly config: ConfigService<AppConfig>) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const headerSecret = request.headers['x-webhook-secret'];
    const expectedSecret = this.config.get('n8n', { infer: true })?.webhookSecret ?? '';

    if (!headerSecret || typeof headerSecret !== 'string') {
      throw new UnauthorizedException('Missing webhook secret');
    }

    if (expectedSecret.length === 0) {
      throw new UnauthorizedException('Webhook secret not configured');
    }

    const headerBuf = Buffer.from(headerSecret);
    const expectedBuf = Buffer.from(expectedSecret);

    if (headerBuf.length !== expectedBuf.length) {
      throw new UnauthorizedException('Invalid webhook secret');
    }

    if (!timingSafeEqual(headerBuf, expectedBuf)) {
      throw new UnauthorizedException('Invalid webhook secret');
    }

    return true;
  }
}
