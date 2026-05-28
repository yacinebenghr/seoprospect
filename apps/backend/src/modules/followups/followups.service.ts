import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import {
  FollowUpStatus,
  FollowUpType,
  PipelineStatusEntity,
  QueueStatus,
  WorkflowType,
} from '@/database/entities/enums';
import { PipelineService } from '@/modules/pipeline/pipeline.service';
import { TriggeredByEntity } from '@/database/entities/enums';

const TERMINAL_STATUSES: PipelineStatusEntity[] = [
  PipelineStatusEntity.REPLIED,
  PipelineStatusEntity.CALL_BOOKED,
  PipelineStatusEntity.PROPOSAL_SENT,
  PipelineStatusEntity.WON,
  PipelineStatusEntity.LOST,
];

@Injectable()
export class FollowupsService {
  constructor(
    @InjectRepository(FollowUp) private readonly followUpRepo: Repository<FollowUp>,
    @InjectRepository(WorkflowQueue) private readonly queueRepo: Repository<WorkflowQueue>,
    private readonly pipelineService: PipelineService,
  ) {}

  async getFollowUps(
    userId: string,
    status?: FollowUpStatus,
    leadId?: string,
  ): Promise<FollowUp[]> {
    const qb = this.followUpRepo
      .createQueryBuilder('fu')
      .innerJoin('fu.lead', 'lead')
      .where('lead.userId = :userId', { userId });

    if (status) {
      qb.andWhere('fu.status = :status', { status });
    }
    if (leadId) {
      qb.andWhere('fu.leadId = :leadId', { leadId });
    }

    return qb.orderBy('fu.scheduledAt', 'ASC').getMany();
  }

  async getDueFollowUps(): Promise<FollowUp[]> {
    return this.followUpRepo.find({
      where: {
        status: FollowUpStatus.SCHEDULED,
        scheduledAt: LessThanOrEqual(new Date()),
      },
      relations: ['lead'],
    });
  }

  async processFollowUp(followUpId: string): Promise<void> {
    const followUp = await this.followUpRepo.findOne({
      where: { id: followUpId },
      relations: ['lead'],
    });

    if (!followUp || !followUp.lead) return;

    if (TERMINAL_STATUSES.includes(followUp.lead.pipelineStatus)) {
      followUp.status = FollowUpStatus.SKIPPED;
      followUp.skipReason = 'Lead in terminal status';
      await this.followUpRepo.save(followUp);
      return;
    }

    const queueItem = this.queueRepo.create({
      workflowType: WorkflowType.FOLLOWUP,
      leadId: followUp.leadId,
      payload: {
        followUpId: followUp.id,
        type: followUp.type,
        leadId: followUp.leadId,
        messageId: followUp.messageId,
      },
      status: QueueStatus.PENDING,
    });
    await this.queueRepo.save(queueItem);

    const statusMap: Record<FollowUpType, PipelineStatusEntity> = {
      [FollowUpType.FOLLOWUP_1]: PipelineStatusEntity.FOLLOWUP_1,
      [FollowUpType.FOLLOWUP_2]: PipelineStatusEntity.FOLLOWUP_2,
      [FollowUpType.FINAL]: PipelineStatusEntity.FOLLOWUP_2,
    };

    await this.pipelineService.updateStatus(
      followUp.leadId,
      statusMap[followUp.type],
      TriggeredByEntity.SYSTEM,
    );
  }

  async cancelForLead(leadId: string): Promise<void> {
    await this.followUpRepo
      .createQueryBuilder()
      .update(FollowUp)
      .set({ status: FollowUpStatus.CANCELLED, skipReason: 'Manually cancelled' })
      .where('leadId = :leadId AND status = :status', {
        leadId,
        status: FollowUpStatus.SCHEDULED,
      })
      .execute();
  }

  async cancel(userId: string, followUpId: string): Promise<FollowUp> {
    const followUp = await this.followUpRepo
      .createQueryBuilder('fu')
      .innerJoin('fu.lead', 'lead')
      .where('fu.id = :followUpId', { followUpId })
      .andWhere('lead.userId = :userId', { userId })
      .getOne();

    if (!followUp) {
      throw new NotFoundException('Follow-up not found');
    }

    followUp.status = FollowUpStatus.CANCELLED;
    followUp.skipReason = 'Cancelled by user';
    return this.followUpRepo.save(followUp);
  }

  async sendNow(userId: string, followUpId: string): Promise<void> {
    const followUp = await this.followUpRepo
      .createQueryBuilder('fu')
      .innerJoin('fu.lead', 'lead')
      .where('fu.id = :followUpId', { followUpId })
      .andWhere('lead.userId = :userId', { userId })
      .getOne();

    if (!followUp) {
      throw new NotFoundException('Follow-up not found');
    }

    await this.processFollowUp(followUpId);
  }
}
