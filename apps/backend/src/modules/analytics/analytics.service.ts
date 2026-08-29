import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Lead } from '@/database/entities/lead.entity';
import { Audit } from '@/database/entities/audit.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { User } from '@/database/entities/user.entity';
import {
  AuditStatusEntity,
  DeliveryStatus,
  FollowUpStatus,
  PipelineStatusEntity,
} from '@/database/entities/enums';
import { DashboardMetrics, PipelineFunnel } from '@seoprospect/shared';
import { PipelineStatus } from '@seoprospect/shared';
import { getDayBoundaries } from '@/common/utils/timezone.util';

export interface DailyUsage {
  auditsToday: number;
  emailsToday: number;
  auditQuotaDaily: number;
  emailQuotaDaily: number;
  planType: string;
}

const STATUS_ORDER: PipelineStatusEntity[] = [
  PipelineStatusEntity.NEW,
  PipelineStatusEntity.AUDIT_READY,
  PipelineStatusEntity.MESSAGE_READY,
  PipelineStatusEntity.SENT,
  PipelineStatusEntity.FOLLOWUP_1,
  PipelineStatusEntity.FOLLOWUP_2,
  PipelineStatusEntity.REPLIED,
  PipelineStatusEntity.CALL_BOOKED,
  PipelineStatusEntity.PROPOSAL_SENT,
  PipelineStatusEntity.WON,
  PipelineStatusEntity.LOST,
];

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    @InjectRepository(Audit) private readonly auditRepo: Repository<Audit>,
    @InjectRepository(OutreachEmail) private readonly outreachRepo: Repository<OutreachEmail>,
    @InjectRepository(FollowUp) private readonly followUpRepo: Repository<FollowUp>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  async getDashboardMetrics(userId: string): Promise<DashboardMetrics> {
    const [
      totalLeads,
      auditsGenerated,
      messagesSent,
      emailsOpened,
      emailsBounced,
      followUpsDueToday,
      replies,
      callsBooked,
      proposalsSent,
      won,
      lost,
    ] = await Promise.all([
      this.leadRepo.count({ where: { userId } }),

      this.auditRepo
        .createQueryBuilder('a')
        .innerJoin('a.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('a.status = :status', { status: AuditStatusEntity.DONE })
        .getCount(),

      this.outreachRepo
        .createQueryBuilder('o')
        .innerJoin('o.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('o.deliveryStatus IN (:...statuses)', {
          statuses: [DeliveryStatus.SENT, DeliveryStatus.OPENED, DeliveryStatus.REPLIED],
        })
        .getCount(),

      this.outreachRepo
        .createQueryBuilder('o')
        .innerJoin('o.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('o.deliveryStatus = :status', { status: DeliveryStatus.OPENED })
        .getCount(),

      this.outreachRepo
        .createQueryBuilder('o')
        .innerJoin('o.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('o.deliveryStatus = :status', { status: DeliveryStatus.BOUNCED })
        .getCount(),

      this.followUpRepo
        .createQueryBuilder('fu')
        .innerJoin('fu.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('fu.status = :status', { status: FollowUpStatus.SCHEDULED })
        .andWhere('fu.scheduledAt <= NOW()')
        .getCount(),

      this.leadRepo.count({ where: { userId, pipelineStatus: PipelineStatusEntity.REPLIED } }),
      this.leadRepo.count({ where: { userId, pipelineStatus: PipelineStatusEntity.CALL_BOOKED } }),
      this.leadRepo.count({ where: { userId, pipelineStatus: PipelineStatusEntity.PROPOSAL_SENT } }),
      this.leadRepo.count({ where: { userId, pipelineStatus: PipelineStatusEntity.WON } }),
      this.leadRepo.count({ where: { userId, pipelineStatus: PipelineStatusEntity.LOST } }),
    ]);

    const conversionRate = totalLeads > 0 ? Math.round((won / totalLeads) * 100 * 100) / 100 : 0;
    const emailOpenRate = messagesSent > 0 ? Math.round((emailsOpened / messagesSent) * 100 * 100) / 100 : 0;

    return {
      totalLeads,
      auditsGenerated,
      messagesSent,
      emailsOpened,
      emailsBounced,
      emailOpenRate,
      followUpsDueToday,
      replies,
      callsBooked,
      proposalsSent,
      won,
      lost,
      conversionRate,
    };
  }

  async getDailyUsage(userId: string): Promise<DailyUsage> {
    // Bornes de journée en heure de Paris (voir timezone.util.ts) — DOIT
    // rester identique au calcul utilisé par les vérifications de quota
    // (audits.service.ts, messages.service.ts, outreach.service.ts), sinon
    // le compteur "utilisé aujourd'hui" affiché à l'utilisateur ne
    // correspondrait plus exactement à ce qui bloque réellement ses actions.
    const { start: today, end: tomorrow } = getDayBoundaries();

    const [auditsToday, emailsToday, user] = await Promise.all([
      this.auditRepo
        .createQueryBuilder('a')
        .innerJoin('a.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('a.createdAt >= :today', { today })
        .andWhere('a.createdAt < :tomorrow', { tomorrow })
        .getCount(),

      this.outreachRepo
        .createQueryBuilder('o')
        .innerJoin('o.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('o.sentAt >= :today', { today })
        .andWhere('o.sentAt < :tomorrow', { tomorrow })
        .getCount(),

      this.userRepo.findOne({ where: { id: userId } }),
    ]);

    return {
      auditsToday,
      emailsToday,
      auditQuotaDaily: user?.auditQuotaDaily ?? 10,
      emailQuotaDaily: user?.emailQuotaDaily ?? 30,
      planType: user?.planType ?? 'FREE',
    };
  }

  /**
   * Returns the last 7 days of activity plus week-over-week totals.
   * Optimised: 3 aggregated SQL queries instead of the previous 27 (7 days × 3 + 6 totals).
   * Each query uses DATE_TRUNC + GROUP BY to return counts per day in one round-trip.
   */
  async getWeeklyTrends(userId: string): Promise<{
    days: { date: string; leadsAdded: number; auditsRun: number; emailsSent: number }[];
    thisWeek: { leads: number; audits: number; emails: number };
    lastWeek: { leads: number; audits: number; emails: number };
  }> {
    const now = new Date();

    // Window: last 14 days (7 for display + 7 for last-week comparison)
    const windowStart = new Date(now);
    windowStart.setDate(windowStart.getDate() - 13);
    windowStart.setHours(0, 0, 0, 0);

    const thisWeekStart = new Date(now);
    thisWeekStart.setDate(thisWeekStart.getDate() - 6);
    thisWeekStart.setHours(0, 0, 0, 0);

    // Build the 7-day date spine (oldest → newest)
    const dateSpine: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      dateSpine.push(d.toISOString().split('T')[0]);
    }

    // Single aggregated query per entity — returns rows of { day: 'YYYY-MM-DD', count: '3' }
    const [leadRows, auditRows, emailRows] = await Promise.all([
      this.leadRepo
        .createQueryBuilder('l')
        .select("DATE_TRUNC('day', l.created_at)::date::text", 'day')
        .addSelect('COUNT(*)', 'count')
        .where('l.userId = :userId', { userId })
        .andWhere('l.created_at >= :start', { start: windowStart })
        .groupBy("DATE_TRUNC('day', l.created_at)")
        .getRawMany<{ day: string; count: string }>(),

      this.auditRepo
        .createQueryBuilder('a')
        .innerJoin('a.lead', 'l')
        .select("DATE_TRUNC('day', a.created_at)::date::text", 'day')
        .addSelect('COUNT(*)', 'count')
        .where('l.userId = :userId', { userId })
        .andWhere('a.status = :status', { status: AuditStatusEntity.DONE })
        .andWhere('a.created_at >= :start', { start: windowStart })
        .groupBy("DATE_TRUNC('day', a.created_at)")
        .getRawMany<{ day: string; count: string }>(),

      this.outreachRepo
        .createQueryBuilder('o')
        .innerJoin('o.lead', 'l')
        .select("DATE_TRUNC('day', o.sent_at)::date::text", 'day')
        .addSelect('COUNT(*)', 'count')
        .where('l.userId = :userId', { userId })
        .andWhere('o.sent_at >= :start', { start: windowStart })
        .groupBy("DATE_TRUNC('day', o.sent_at)")
        .getRawMany<{ day: string; count: string }>(),
    ]);

    // Build lookup maps keyed by YYYY-MM-DD
    const leadMap = new Map(leadRows.map((r) => [r.day, parseInt(r.count, 10)]));
    const auditMap = new Map(auditRows.map((r) => [r.day, parseInt(r.count, 10)]));
    const emailMap = new Map(emailRows.map((r) => [r.day, parseInt(r.count, 10)]));

    const thisWeekStartStr = thisWeekStart.toISOString().split('T')[0];

    // Build per-day array for the last 7 days
    const days = dateSpine.map((date) => ({
      date,
      leadsAdded: leadMap.get(date) ?? 0,
      auditsRun: auditMap.get(date) ?? 0,
      emailsSent: emailMap.get(date) ?? 0,
    }));

    // Week totals derived from the maps (no extra queries)
    let twLeads = 0, twAudits = 0, twEmails = 0;
    let lwLeads = 0, lwAudits = 0, lwEmails = 0;

    for (const [day, count] of leadMap) {
      if (day >= thisWeekStartStr) twLeads += count;
      else lwLeads += count;
    }
    for (const [day, count] of auditMap) {
      if (day >= thisWeekStartStr) twAudits += count;
      else lwAudits += count;
    }
    for (const [day, count] of emailMap) {
      if (day >= thisWeekStartStr) twEmails += count;
      else lwEmails += count;
    }

    return {
      days,
      thisWeek: { leads: twLeads, audits: twAudits, emails: twEmails },
      lastWeek: { leads: lwLeads, audits: lwAudits, emails: lwEmails },
    };
  }

  /** Top niches by lead count + avg SEO score + conversion rate. Excludes nulls. */
  async getNicheBreakdown(userId: string): Promise<{
    niche: string;
    leadCount: number;
    avgScore: number;
    wonCount: number;
  }[]> {
    const rows = await this.leadRepo
      .createQueryBuilder('l')
      .select('l.niche', 'niche')
      .addSelect('COUNT(*)', 'leadCount')
      .addSelect('ROUND(AVG(l.lead_score)::numeric, 0)', 'avgScore')
      .addSelect(`COUNT(*) FILTER (WHERE l.pipeline_status = '${PipelineStatusEntity.WON}')`, 'wonCount')
      .where('l.userId = :userId', { userId })
      .andWhere('l.niche IS NOT NULL')
      .andWhere("l.niche != ''")
      .groupBy('l.niche')
      .orderBy('"leadCount"', 'DESC')
      .limit(6)
      .getRawMany<{ niche: string; leadCount: string; avgScore: string; wonCount: string }>();

    return rows.map((r) => ({
      niche: r.niche,
      leadCount: parseInt(r.leadCount, 10),
      avgScore: Math.round(parseFloat(r.avgScore ?? '0')),
      wonCount: parseInt(r.wonCount, 10),
    }));
  }

  /**
   * Taux de conversion basés sur les ÉVÉNEMENTS de pipeline, pas sur l'état
   * courant du funnel. L'ancien calcul (frontend, dérivé de /funnel) sortait
   * du dénominateur tout lead SENT passé ensuite LOST — les taux affichés
   * gonflaient artificiellement à mesure que l'utilisateur nettoyait son
   * pipeline. Ici un lead compte comme « a reçu un email » s'il est passé
   * par SENT (ou au-delà) À UN MOMENT de son historique, quel que soit son
   * statut actuel.
   *
   * Le statut courant est inclus en OR de défense : un lead dont la
   * transition n'aurait pas généré d'événement (donnée historique) reste
   * compté correctement.
   */
  async getConversionRates(userId: string): Promise<{
    totalLeads: number;
    reachedSent: number;
    reachedReplied: number;
    won: number;
  }> {
    const SENT_PLUS: PipelineStatusEntity[] = [
      PipelineStatusEntity.SENT,
      PipelineStatusEntity.FOLLOWUP_1,
      PipelineStatusEntity.FOLLOWUP_2,
      PipelineStatusEntity.REPLIED,
      PipelineStatusEntity.CALL_BOOKED,
      PipelineStatusEntity.PROPOSAL_SENT,
      PipelineStatusEntity.WON,
    ];
    const REPLIED_PLUS: PipelineStatusEntity[] = [
      PipelineStatusEntity.REPLIED,
      PipelineStatusEntity.CALL_BOOKED,
      PipelineStatusEntity.PROPOSAL_SENT,
      PipelineStatusEntity.WON,
    ];
    const WON_ONLY: PipelineStatusEntity[] = [PipelineStatusEntity.WON];

    const countReached = (statuses: PipelineStatusEntity[]): Promise<number> =>
      this.leadRepo
        .createQueryBuilder('l')
        .where('l.userId = :userId', { userId })
        .andWhere(
          new Brackets((qb) =>
            qb
              .where('l.pipeline_status IN (:...statuses)', { statuses })
              .orWhere(
                'EXISTS (SELECT 1 FROM pipeline_events pe WHERE pe.lead_id = l.id AND pe.to_status IN (:...statuses))',
                { statuses },
              ),
          ),
        )
        .getCount();

    const [totalLeads, reachedSent, reachedReplied, won] = await Promise.all([
      this.leadRepo.count({ where: { userId } }),
      countReached(SENT_PLUS),
      countReached(REPLIED_PLUS),
      countReached(WON_ONLY),
    ]);

    return { totalLeads, reachedSent, reachedReplied, won };
  }

  /**
   * Répartition par étape des leads "bloqués" (aucune activité depuis N
   * jours, encore dans le pipeline actif) — même définition que le filtre
   * `staleDays` de LeadsRepository (exclut WON/LOST). Avant cet endpoint,
   * analytics/page.tsx dérivait cette répartition côté client à partir d'un
   * appel `/leads?staleDays=14&limit=200` : le total affiché en en-tête
   * (`total` exact, renvoyé par la même requête) restait correct, mais la
   * répartition par étape ne portait que sur les 200 premières lignes
   * renvoyées — au-delà de 200 leads bloqués simultanément, la somme des
   * chips par étape ne correspondait plus au total affiché juste au-dessus,
   * ce qui a l'air d'un bug de calcul aux yeux de l'utilisateur. Ici,
   * GROUP BY côté SQL : exact quel que soit le volume, aucune limite.
   */
  async getStaleLeadsBreakdown(
    userId: string,
    staleDays = 14,
  ): Promise<{ total: number; byStage: Record<string, number> }> {
    const rows = await this.leadRepo
      .createQueryBuilder('l')
      .select('l.pipeline_status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('l.userId = :userId', { userId })
      .andWhere(`l.updated_at < NOW() - (:staleDays || ' days')::interval`, { staleDays })
      .andWhere('l.pipeline_status NOT IN (:...closedStatuses)', {
        closedStatuses: [PipelineStatusEntity.WON, PipelineStatusEntity.LOST],
      })
      .groupBy('l.pipeline_status')
      .getRawMany<{ status: string; count: string }>();

    const byStage = Object.fromEntries(rows.map((r) => [r.status, parseInt(r.count, 10)]));
    const total = rows.reduce((sum, r) => sum + parseInt(r.count, 10), 0);
    return { total, byStage };
  }

  async getPipelineFunnel(userId: string): Promise<PipelineFunnel> {
    const rows = await this.leadRepo
      .createQueryBuilder('l')
      .select('l.pipeline_status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('l.userId = :userId', { userId })
      .groupBy('l.pipeline_status')
      .getRawMany<{ status: PipelineStatusEntity; count: string }>();

    const countMap = new Map(rows.map((r) => [r.status, parseInt(r.count, 10)]));
    const total = rows.reduce((sum, r) => sum + parseInt(r.count, 10), 0);

    const stages = STATUS_ORDER.map((status) => {
      const count = countMap.get(status) ?? 0;
      return {
        status: status as unknown as PipelineStatus,
        count,
        percentage: total > 0 ? Math.round((count / total) * 100 * 100) / 100 : 0,
      };
    });

    return { stages, total };
  }
}
