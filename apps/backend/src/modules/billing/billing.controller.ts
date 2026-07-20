import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser, JwtUser } from '@/common/decorators/current-user.decorator';
import { BillingService } from './billing.service';
import { CreateCheckoutDto } from './dto/billing.dto';

@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  /** Crée une session Stripe Checkout et retourne l'URL de redirection. */
  @Post('checkout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  createCheckout(@CurrentUser() user: JwtUser, @Body() dto: CreateCheckoutDto) {
    return this.billingService.createCheckoutSession(user.userId, dto.plan);
  }

  /** Ouvre le portail client Stripe (gestion / annulation d'abonnement). */
  @Post('portal')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  createPortal(@CurrentUser() user: JwtUser) {
    return this.billingService.createPortalSession(user.userId);
  }

  /** Statut de l'abonnement courant (renouvellement, annulation programmée). */
  @Get('subscription')
  @UseGuards(JwtAuthGuard)
  getSubscription(@CurrentUser() user: JwtUser) {
    return this.billingService.getSubscriptionInfo(user.userId);
  }

  /**
   * Webhook Stripe — route publique, authentifiée par la signature
   * `Stripe-Signature` vérifiée sur le corps brut (main.ts: rawBody: true).
   */
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 200, ttl: 60_000 } })
  webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string | undefined,
  ) {
    return this.billingService.handleWebhook(req.rawBody, signature);
  }
}
