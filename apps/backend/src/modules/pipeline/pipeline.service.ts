import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Lead } from '@/database/entities/lead.entity';
import { PipelineEvent } from '@/database/entities/pipeline-event.entity';
import { PipelineStatusEntity, TriggeredByEntity } from '@/database/entities/enums';
import { KanbanBoard } from '@seoprospect/shared';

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
export class PipelineService {
  constructor(
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    @InjectRepository(PipelineEvent) private readonly eventRepo: Repository<PipelineEvent>,
  ) {}

  async updateStatus(
    leadId: string,
    newStatus: PipelineStatusEntity,
    triggeredBy: TriggeredByEntity = TriggeredByEntity.USER,
    notes?: string,
  ): Promise<Lead> {
    const lead = await this.leadRepo.findOne({ where: { id: leadId } });
    if (!lead) {
      throw new NotFoundException('Lead not found');
    }

    const fromStatus = lead.pipelineStatus;

    const fromIdx = STATUS_ORDER.indexOf(fromStatus);
    const toIdx = STATUS_ORDER.indexOf(newStatus);

    if (toIdx < fromIdx && newStatus !== PipelineStatusEntity.LOST) {
      return lead;
    }

    lead.pipelineStatus = newStatus;
    await this.leadRepo.save(lead);

    const event = this.eventRepo.create({
      leadId,
      fromStatus,
      toStatus: newStatus,
      triggeredBy,
      notes: notes ?? null,
    });
    await this.eventRepo.save(event);

    return lead;
  }

  async updateStatusByUser(
    userId: string,
    leadId: string,
    newStatus: PipelineStatusEntity,
    notes?: string,
  ): Promise<Lead> {
    const lead = await this.leadRepo.findOne({ where: { id: leadId, userId } });
    if (!lead) {
      throw new NotFoundException('Lead not found');
    }
    return this.updateStatus(leadId, newStatus, TriggeredByEntity.USER, notes);
  }

  async getKanban(userId: string): Promise<KanbanBoard> {
    const leads = await this.leadRepo.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });

    const columns = STATUS_ORDER.map((status) => ({
      status: status as unknown as import('@seoprospect/shared').PipelineStatus,
      leads: leads
        .filter((l) => l.pipelineStatus === status)
        .map((l) => ({
          id: l.id,
          userId: l.userId,
          companyName: l.companyName,
          website: l.website,
          niche: l.niche,
          city: l.city,
          country: l.country,
          contactName: l.contactName,
          contactEmail: l.contactEmail,
          linkedinUrl: l.linkedinUrl,
          phone: l.phone,
          notes: l.notes,
          source: l.source as unknown as import('@seoprospect/shared').LeadSource,
          leadScore: l.leadScore,
          pipelineStatus: l.pipelineStatus as unknown as import('@seoprospect/shared').PipelineStatus,
          createdAt: l.createdAt.toISOString(),
          updatedAt: l.updatedAt.toISOString(),
        })),
    }));

    return { columns };
  }

  async getTimeline(userId: string, leadId: string): Promise<PipelineEvent[]> {
    const lead = await this.leadRepo.findOne({ where: { id: leadId, userId } });
    if (!lead) {
      throw new NotFoundException('Lead not found');
    }

    return this.eventRepo.find({
      where: { leadId },
      order: { createdAt: 'DESC' },
    });
  }
}
