import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Audit } from '@/database/entities/audit.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { AuditStatusEntity, QueueStatus, WorkflowType } from '@/database/entities/enums';
import { LeadsRepository } from '@/modules/leads/leads.repository';
import { AppConfig } from '@/config/configuration';

@Injectable()
export class AuditsService {
  constructor(
    @InjectRepository(Audit) private readonly auditRepo: Repository<Audit>,
    @InjectRepository(WorkflowQueue) private readonly queueRepo: Repository<WorkflowQueue>,
    private readonly leadsRepo: LeadsRepository,
    private readonly config: ConfigService<AppConfig>,
  ) {}

  async runAudit(userId: string, leadId: string): Promise<{ auditId: string; queued: boolean }> {
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) {
      throw new NotFoundException('Lead not found');
    }

    const pending = await this.auditRepo.findOne({
      where: { leadId, status: AuditStatusEntity.PENDING },
    });
    if (pending) {
      throw new BadRequestException('An audit is already pending for this lead');
    }

    const inProgress = await this.auditRepo.findOne({
      where: { leadId, status: AuditStatusEntity.IN_PROGRESS },
    });
    if (inProgress) {
      throw new BadRequestException('An audit is already in progress for this lead');
    }

    const audit = this.auditRepo.create({
      leadId,
      status: AuditStatusEntity.PENDING,
    });
    await this.auditRepo.save(audit);

    const queueItem = this.queueRepo.create({
      workflowType: WorkflowType.AUDIT,
      leadId,
      payload: { auditId: audit.id, website: lead.website, leadId },
      status: QueueStatus.PENDING,
    });
    await this.queueRepo.save(queueItem);

    return { auditId: audit.id, queued: true };
  }

  async getAuditById(userId: string, auditId: string): Promise<Audit> {
    const audit = await this.auditRepo
      .createQueryBuilder('audit')
      .innerJoin('audit.lead', 'lead')
      .where('audit.id = :auditId', { auditId })
      .andWhere('lead.userId = :userId', { userId })
      .getOne();

    if (!audit) {
      throw new NotFoundException('Audit not found');
    }
    return audit;
  }

  async getAuditsForLead(userId: string, leadId: string): Promise<Audit[]> {
    // Verify lead belongs to user
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) return [];
    return this.auditRepo.find({
      where: { leadId },
      order: { createdAt: 'DESC' },
    });
  }

  async getLatestAuditForLead(leadId: string): Promise<Audit | null> {
    return this.auditRepo.findOne({
      where: { leadId, status: AuditStatusEntity.DONE },
      order: { createdAt: 'DESC' },
    });
  }

  async updateAuditFromCallback(
    auditId: string,
    data: Partial<Audit>,
  ): Promise<Audit> {
    const audit = await this.auditRepo.findOne({ where: { id: auditId } });
    if (!audit) {
      throw new NotFoundException('Audit not found');
    }
    Object.assign(audit, data);
    return this.auditRepo.save(audit);
  }
}
