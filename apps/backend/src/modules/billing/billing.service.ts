import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { createHmac, timingSafeEqual } from 'crypto';
import { User } from '@/database/entities/user.entity';
import { StripeEventRecord } from '@/database/entities/stripe-event.entity';
import { PlanType } from '@/database/entities/enums';
import { AppConfig } from '@/config/configuration';
import { PaidPlan } from './dto/billing.dto';

/**
 * GAP-06 — Intégration Stripe.
 *
 * Implémentation via l'API REST Stripe (fetch natif Node) plutôt que le SDK
 * `stripe` : la surface utilisée est minime (customers, checkout sessions,
 * portal sessions) et cela évite une dépendance supplémentaire. La
 * vérification de signature webhook suit la spec officielle Stripe
 * (HMAC-SHA256 sur `${timestamp}.${payload}`, comparaison timing-safe,
 * tolérance 5 minutes).
 */

const STRIPE_API = 'https://api.stripe.com/v1';
const WEBHOOK_TOLERANCE_SECONDS = 300;

/** Quotas journaliers appliqués à chaque plan (source de vérité côté billing). */
const PLAN_QUOTAS: Record<PlanType, { audits: number; emails: number }> = {
  [PlanType.FREE]: { audits: 10, emails: 30 },
  [PlanType.STARTER]: { audits: 50, emails: 100 },
  [PlanType.PRO]: { audits: 200, emails: 500 },
  // "Illimité" commercial = plafond technique très haut (garde anti-abus).
  [PlanType.AGENCY]: { audits: 100_000, emails: 100_000 },
};

interface StripeCheckoutSession {
  id: string;
  url: string | null;
  customer: string | null;
  subscription: string | null;
  metadata?: Record<string, string>;
}

interface StripeSubscription {
  id: string;
  customer: string;
  status: string;
  items?: { data?: Array<{ price?: { id?: string } }> };
}

interface StripeSubscriptionDetail {
  id: string;
  status: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  items?: { data?: Array<{ price?: { id?: string }; current_period_end?: number }> };
  /** Présent quand un changement de plan est programmé via le portail (downgrade). */
  schedule?: string | { id?: string } | null;
}

interface StripeSubscriptionSchedule {
  current_phase?: { start_date?: number; end_date?: number } | null;
  phases?: Array<{
    start_date?: number;
    items?: Array<{ price?: string | { id?: string } }>;
  }>;
}

/** Réponse de GET /billing/subscription — consommée par la page Settings. */
export interface SubscriptionInfo {
  active: boolean;
  status: string | null;
  plan: PaidPlan | null;
  cancelAtPeriodEnd: boolean;
  /** ISO 8601 — fin de la période en cours (renouvellement ou fin d'accès). */
  currentPeriodEnd: string | null;
  /** Plan cible si un changement (downgrade) est programmé via le portail Stripe. */
  scheduledPlan: PaidPlan | null;
}

interface StripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(StripeEventRecord)
    private readonly stripeEventRepo: Repository<StripeEventRecord>,
    private readonly config: ConfigService<AppConfig>,
  ) {}

  // ---------------------------------------------------------------- helpers

  private get stripeConfig() {
    return this.config.get('stripe', { infer: true });
  }

  private assertConfigured(): { secretKey: string; prices: Record<PaidPlan, string> } {
    const stripe = this.stripeConfig;
    if (!stripe?.secretKey) {
      throw new BadRequestException(
        "Le paiement en ligne n'est pas encore activé sur cette instance. Contactez-nous à billing@seoprospect.io pour upgrader.",
      );
    }
    return { secretKey: stripe.secretKey, prices: stripe.prices };
  }

  /** Appel API Stripe form-encodé (format attendu par l'API REST). */
  private async stripeRequest<T>(
    path: string,
    params: Record<string, string>,
  ): Promise<T> {
    const { secretKey } = this.assertConfigured();
    const body = new URLSearchParams(params).toString();

    let response: Response;
    try {
      response = await fetch(`${STRIPE_API}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      });
    } catch (err) {
      this.logger.error(`Stripe unreachable on ${path}: ${(err as Error).message}`);
      throw new BadRequestException(
        'Le service de paiement est momentanément indisponible. Réessayez dans quelques instants.',
      );
    }

    const json = (await response.json()) as T & { error?: { message?: string; type?: string } };
    if (!response.ok) {
      this.logger.error(
        `Stripe error on ${path}: ${json.error?.type ?? response.status} — ${json.error?.message ?? 'unknown'}`,
      );
      throw new BadRequestException(
        'La création de la session de paiement a échoué. Réessayez ou contactez le support.',
      );
    }
    return json;
  }

  /** Appel API Stripe en lecture (GET). */
  private async stripeGet<T>(path: string): Promise<T> {
    const { secretKey } = this.assertConfigured();

    let response: Response;
    try {
      response = await fetch(`${STRIPE_API}${path}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${secretKey}` },
      });
    } catch (err) {
      this.logger.error(`Stripe unreachable on GET ${path}: ${(err as Error).message}`);
      throw new BadRequestException(
        'Le service de paiement est momentanément indisponible. Réessayez dans quelques instants.',
      );
    }

    const json = (await response.json()) as T & { error?: { message?: string; type?: string } };
    if (!response.ok) {
      this.logger.error(
        `Stripe error on GET ${path}: ${json.error?.type ?? response.status} — ${json.error?.message ?? 'unknown'}`,
      );
      throw new BadRequestException(
        'La récupération des informations d’abonnement a échoué. Réessayez plus tard.',
      );
    }
    return json;
  }

  /** Crée le customer Stripe au premier checkout, le réutilise ensuite. */
  private async ensureCustomer(user: User): Promise<string> {
    if (user.stripeCustomerId) return user.stripeCustomerId;

    const customer = await this.stripeRequest<{ id: string }>('/customers', {
      email: user.email,
      name: user.fullName,
      'metadata[userId]': user.id,
    });

    user.stripeCustomerId = customer.id;
    await this.userRepo.update(user.id, { stripeCustomerId: customer.id });
    this.logger.log(`Stripe customer ${customer.id} created for user ${user.id}`);
    return customer.id;
  }

  private priceForPlan(plan: PaidPlan): string {
    const { prices } = this.assertConfigured();
    const priceId = prices[plan];
    if (!priceId) {
      throw new BadRequestException(
        `Le plan ${plan} n'est pas encore disponible au paiement en ligne. Contactez-nous à billing@seoprospect.io.`,
      );
    }
    return priceId;
  }

  private planForPrice(priceId: string | undefined): PaidPlan | null {
    if (!priceId) return null;
    const prices = this.stripeConfig?.prices;
    if (!prices) return null;
    const entry = (Object.entries(prices) as Array<[PaidPlan, string]>).find(
      ([, id]) => id === priceId,
    );
    return entry ? entry[0] : null;
  }

  // ---------------------------------------------------------------- checkout

  async createCheckoutSession(
    userId: string,
    plan: PaidPlan,
  ): Promise<{ url: string }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');

    if (user.planType === (plan as string)) {
      throw new BadRequestException('Vous êtes déjà sur ce plan.');
    }

    // Garde anti-double-abonnement : un client déjà abonné qui passe par
    // Checkout créerait une SECONDE subscription Stripe (double facturation
    // chaque mois — le webhook mettrait à jour le plan mais n'annulerait pas
    // l'ancien abonnement). Le changement de plan d'un abonné existant doit
    // passer par le portail de facturation (prorata géré par Stripe).
    // Si l'abonnement référencé n'est plus actif côté Stripe (résilié,
    // webhook manqué), on laisse passer pour ne pas bloquer un réabonnement.
    if (user.stripeSubscriptionId) {
      try {
        const existing = await this.stripeGet<StripeSubscriptionDetail>(
          `/subscriptions/${encodeURIComponent(user.stripeSubscriptionId)}`,
        );
        if (['active', 'trialing', 'past_due', 'unpaid'].includes(existing.status)) {
          throw new BadRequestException(
            'Vous avez déjà un abonnement actif. Utilisez « Gérer mon abonnement » pour changer de plan — le prorata est appliqué automatiquement par Stripe.',
          );
        }
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        this.logger.warn(
          `Could not verify existing subscription ${user.stripeSubscriptionId} before checkout (user ${user.id}) — allowing checkout`,
        );
      }
    }

    const priceId = this.priceForPlan(plan);
    const customerId = await this.ensureCustomer(user);
    const frontendUrl = this.config.get('frontendUrl', { infer: true }) ?? 'http://localhost:3000';

    const session = await this.stripeRequest<StripeCheckoutSession>(
      '/checkout/sessions',
      {
        mode: 'subscription',
        customer: customerId,
        'line_items[0][price]': priceId,
        'line_items[0][quantity]': '1',
        success_url: `${frontendUrl}/settings?upgrade=success&plan=${plan}`,
        cancel_url: `${frontendUrl}/settings?upgrade=cancelled`,
        allow_promotion_codes: 'true',
        'metadata[userId]': user.id,
        'metadata[plan]': plan,
        'subscription_data[metadata][userId]': user.id,
        'subscription_data[metadata][plan]': plan,
      },
    );

    if (!session.url) {
      throw new BadRequestException(
        'La session de paiement a été créée mais aucune URL de redirection n’a été retournée. Réessayez.',
      );
    }

    this.logger.log(`Checkout session ${session.id} created (user ${user.id} → ${plan})`);
    return { url: session.url };
  }

  // ------------------------------------------------------------------ portal

  async createPortalSession(userId: string): Promise<{ url: string }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');
    if (!user.stripeCustomerId) {
      throw new BadRequestException(
        "Aucun abonnement Stripe n'est associé à votre compte. Souscrivez d'abord à un plan payant.",
      );
    }

    const frontendUrl = this.config.get('frontendUrl', { infer: true }) ?? 'http://localhost:3000';
    const session = await this.stripeRequest<{ url: string }>(
      '/billing_portal/sessions',
      {
        customer: user.stripeCustomerId,
        return_url: `${frontendUrl}/settings`,
      },
    );
    return { url: session.url };
  }

  // ------------------------------------------------------------ subscription

  /**
   * Informations d'abonnement pour la page Settings : statut, plan,
   * date de renouvellement / de fin d'accès après annulation.
   * Ne lève jamais si l'utilisateur n'a simplement pas d'abonnement —
   * retourne `active: false` (la page Settings affiche alors le plan FREE).
   */
  async getSubscriptionInfo(userId: string): Promise<SubscriptionInfo> {
    const empty: SubscriptionInfo = {
      active: false,
      status: null,
      plan: null,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
      scheduledPlan: null,
    };

    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');
    if (!user.stripeSubscriptionId || !this.stripeConfig?.secretKey) return empty;

    let subscription: StripeSubscriptionDetail;
    try {
      subscription = await this.stripeGet<StripeSubscriptionDetail>(
        `/subscriptions/${encodeURIComponent(user.stripeSubscriptionId)}`,
      );
    } catch {
      // Abonnement supprimé côté Stripe ou API indisponible : ne pas casser
      // la page Settings pour une info secondaire.
      this.logger.warn(`Could not fetch subscription ${user.stripeSubscriptionId} for user ${userId}`);
      return empty;
    }

    const periodEndUnix =
      subscription.current_period_end ??
      subscription.items?.data?.[0]?.current_period_end;
    const currentPlan = this.planForPrice(subscription.items?.data?.[0]?.price?.id);

    return {
      active: subscription.status === 'active' || subscription.status === 'trialing',
      status: subscription.status,
      plan: currentPlan,
      cancelAtPeriodEnd: subscription.cancel_at_period_end ?? false,
      currentPeriodEnd: periodEndUnix ? new Date(periodEndUnix * 1000).toISOString() : null,
      scheduledPlan: await this.getScheduledPlan(subscription, currentPlan),
    };
  }

  /**
   * Plan cible d'un changement programmé via le portail Stripe (downgrade).
   * Un downgrade crée une subscription schedule dont la phase suivante porte
   * le nouveau price. Retourne null si aucun changement n'est programmé, si
   * la phase suivante garde le même plan, ou si Stripe est injoignable
   * (info secondaire — ne doit jamais casser GET /billing/subscription).
   */
  private async getScheduledPlan(
    subscription: StripeSubscriptionDetail,
    currentPlan: PaidPlan | null,
  ): Promise<PaidPlan | null> {
    const scheduleId =
      typeof subscription.schedule === 'string'
        ? subscription.schedule
        : subscription.schedule?.id;
    if (!scheduleId) return null;

    let schedule: StripeSubscriptionSchedule;
    try {
      schedule = await this.stripeGet<StripeSubscriptionSchedule>(
        `/subscription_schedules/${encodeURIComponent(scheduleId)}`,
      );
    } catch {
      this.logger.warn(`Could not fetch subscription schedule ${scheduleId}`);
      return null;
    }

    const currentPhaseEnd = schedule.current_phase?.end_date;
    const nextPhase =
      schedule.phases?.find(
        (phase) => currentPhaseEnd != null && (phase.start_date ?? 0) >= currentPhaseEnd,
      ) ?? (schedule.phases && schedule.phases.length > 1 ? schedule.phases[schedule.phases.length - 1] : undefined);
    if (!nextPhase) return null;

    const rawPrice = nextPhase.items?.[0]?.price;
    const priceId = typeof rawPrice === 'string' ? rawPrice : rawPrice?.id;
    const nextPlan = this.planForPrice(priceId);
    return nextPlan && nextPlan !== currentPlan ? nextPlan : null;
  }

  // ----------------------------------------------------------------- webhook

  /**
   * Vérifie la signature `Stripe-Signature` (format `t=...,v1=...`) sur le
   * corps BRUT de la requête, puis applique l'événement.
   */
  async handleWebhook(rawBody: Buffer | undefined, signatureHeader: string | undefined): Promise<{ received: boolean }> {
    const webhookSecret = this.stripeConfig?.webhookSecret;
    if (!webhookSecret) {
      this.logger.warn('Stripe webhook received but STRIPE_WEBHOOK_SECRET is not configured — rejecting');
      throw new UnauthorizedException('Webhook non configuré.');
    }
    if (!rawBody || !signatureHeader) {
      throw new UnauthorizedException('Signature Stripe manquante.');
    }

    const parts = signatureHeader.split(',').reduce<Record<string, string[]>>((acc, part) => {
      const [key, value] = part.split('=');
      if (key && value) (acc[key] ??= []).push(value);
      return acc;
    }, {});

    const timestamp = parts['t']?.[0];
    const signatures = parts['v1'] ?? [];
    if (!timestamp || signatures.length === 0) {
      throw new UnauthorizedException('Signature Stripe invalide.');
    }

    const age = Math.abs(Math.floor(Date.now() / 1000) - parseInt(timestamp, 10));
    if (Number.isNaN(age) || age > WEBHOOK_TOLERANCE_SECONDS) {
      throw new UnauthorizedException('Signature Stripe expirée.');
    }

    const expected = createHmac('sha256', webhookSecret)
      .update(`${timestamp}.${rawBody.toString('utf8')}`)
      .digest('hex');
    const expectedBuf = Buffer.from(expected);
    const valid = signatures.some((sig) => {
      const sigBuf = Buffer.from(sig);
      return sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf);
    });
    if (!valid) {
      this.logger.warn('Stripe webhook signature mismatch — rejecting');
      throw new UnauthorizedException('Signature Stripe invalide.');
    }

    let event: StripeEvent;
    try {
      event = JSON.parse(rawBody.toString('utf8')) as StripeEvent;
    } catch {
      throw new BadRequestException('Payload webhook illisible.');
    }

    // Idempotence : Stripe retry les webhooks jusqu'à 3 jours tant qu'il n'a
    // pas reçu de 200. INSERT ... ON CONFLICT DO NOTHING sert de verrou —
    // si l'événement a déjà été enregistré, on répond 200 sans le ré-appliquer
    // (un retry tardif pourrait sinon écraser un état plus récent, ex :
    // re-passer en plan payant un utilisateur qui vient d'annuler).
    if (event.id) {
      const insertResult = await this.stripeEventRepo
        .createQueryBuilder()
        .insert()
        .values({ id: event.id, type: event.type })
        .orIgnore()
        .returning('id')
        .execute();
      const alreadyProcessed = (insertResult.raw as unknown[]).length === 0;
      if (alreadyProcessed) {
        this.logger.log(`Stripe event ${event.id} (${event.type}) already processed — skipping (retry)`);
        return { received: true };
      }
    } else {
      this.logger.warn('Stripe event without id — processing without idempotency guard');
    }

    switch (event.type) {
      case 'checkout.session.completed':
        await this.onCheckoutCompleted(event.data.object as unknown as StripeCheckoutSession);
        break;
      case 'customer.subscription.updated':
        await this.onSubscriptionUpdated(event.data.object as unknown as StripeSubscription);
        break;
      case 'customer.subscription.deleted':
        await this.onSubscriptionDeleted(event.data.object as unknown as StripeSubscription);
        break;
      default:
        this.logger.log(`Stripe event ${event.type} ignored (no handler)`);
    }

    return { received: true };
  }

  private async onCheckoutCompleted(session: StripeCheckoutSession): Promise<void> {
    const userId = session.metadata?.['userId'];
    const plan = session.metadata?.['plan'] as PaidPlan | undefined;
    if (!userId || !plan || !(plan in PLAN_QUOTAS)) {
      this.logger.warn(`checkout.session.completed without usable metadata (session ${session.id})`);
      return;
    }
    await this.applyPlan(userId, plan as PlanType, {
      stripeCustomerId: session.customer,
      stripeSubscriptionId: session.subscription,
    });
  }

  private async onSubscriptionUpdated(subscription: StripeSubscription): Promise<void> {
    // Un changement de plan effectué depuis le portail Stripe arrive ici.
    if (subscription.status !== 'active' && subscription.status !== 'trialing') return;
    const plan = this.planForPrice(subscription.items?.data?.[0]?.price?.id);
    if (!plan) return;

    const user = await this.userRepo.findOne({
      where: { stripeCustomerId: subscription.customer },
    });
    if (!user) {
      this.logger.warn(`subscription.updated for unknown customer ${subscription.customer}`);
      return;
    }
    if (user.planType === (plan as string) && user.stripeSubscriptionId === subscription.id) return;
    await this.applyPlan(user.id, plan as PlanType, { stripeSubscriptionId: subscription.id });
  }

  private async onSubscriptionDeleted(subscription: StripeSubscription): Promise<void> {
    const user = await this.userRepo.findOne({
      where: { stripeCustomerId: subscription.customer },
    });
    if (!user) {
      this.logger.warn(`subscription.deleted for unknown customer ${subscription.customer}`);
      return;
    }
    await this.applyPlan(user.id, PlanType.FREE, { stripeSubscriptionId: null });
  }

  /**
   * Purge quotidienne du registre d'idempotence : Stripe ne retry jamais un
   * webhook au-delà de 3 jours — les entrées de plus de 30 jours sont mortes.
   * Tous les jours à 04:15 (heure creuse, hors pics d'envoi).
   */
  @Cron('15 4 * * *')
  async purgeOldStripeEvents(): Promise<void> {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const result = await this.stripeEventRepo.delete({ processedAt: LessThan(cutoff) });
    if (result.affected) {
      this.logger.log(`Purged ${result.affected} stripe_events older than 30 days`);
    }
  }

  /** Applique le plan + quotas correspondants. Source unique de vérité. */
  private async applyPlan(
    userId: string,
    plan: PlanType,
    stripeIds: { stripeCustomerId?: string | null; stripeSubscriptionId?: string | null },
  ): Promise<void> {
    const quotas = PLAN_QUOTAS[plan];
    const update: Pick<User, 'planType' | 'auditQuotaDaily' | 'emailQuotaDaily'> &
      Partial<Pick<User, 'stripeCustomerId' | 'stripeSubscriptionId'>> = {
      planType: plan,
      auditQuotaDaily: quotas.audits,
      emailQuotaDaily: quotas.emails,
    };
    if (stripeIds.stripeCustomerId !== undefined && stripeIds.stripeCustomerId !== null) {
      update.stripeCustomerId = stripeIds.stripeCustomerId;
    }
    if (stripeIds.stripeSubscriptionId !== undefined) {
      update.stripeSubscriptionId = stripeIds.stripeSubscriptionId;
    }
    await this.userRepo.update(userId, update);
    this.logger.log(`User ${userId} moved to plan ${plan} (audits ${quotas.audits}/j, emails ${quotas.emails}/j)`);
  }
}
