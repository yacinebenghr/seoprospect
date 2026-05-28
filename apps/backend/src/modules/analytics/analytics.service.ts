import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Lead } from '@/database/entities/lead.entity';
import { Audit } from '@/database/entities/audit.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import {
  AuditStatusEntity,
  DeliveryStatus,
  FollowUpStatus,
  PipelineStatusEntity,
} from '@/database/entities/enums';
import { DashboardMetrics, PipelineFunnel } from '@seoprospect/shared';
import { PipelineStatus } from '@seoprospect/shared';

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
  ) {}

  async getDashboardMetrics(userId: string): Promise<DashboardMetrics> {
    const [
      totalLeads,
      auditsGenerated,
      messagesSent,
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
        .andWhere('o.deliveryStatus = :status', { status: DeliveryStatus.SENT })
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

    return {
      totalLeads,
      auditsGenerated,
      messagesSent,
      followUpsDueToday,
      replies,
      callsBooked,
      proposalsSent,
      won,
      lost,
      conversionRate,
    };
  }

  async getPipelineFunnel(userId: string): Promise<PipelineFunnel> {
    const leads = await this.leadRepo.find({ where: { userId } });
    const total = leads.length;

    const stages = STATUS_ORDER.map((status) => {
      const count = leads.filter((l) => l.pipelineStatus === status).length;
      return {
        status: status as unknown as PipelineStatus,
        count,
        percentage: total > 0 ? Math.round((count / total) * 100 * 100) / 100 : 0,
      };
    });

    return { stages, total };
  }
}
