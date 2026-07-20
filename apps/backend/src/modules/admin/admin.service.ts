import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '@/database/entities/user.entity';
import { Lead } from '@/database/entities/lead.entity';
import { Audit } from '@/database/entities/audit.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { AuditStatusEntity, QueueStatus } from '@/database/entities/enums';

export interface AdminStats {
  users: {
    total: number;
    byPlan: Record<string, number>;
    newLast7Days: number;
    newLast30Days: number;
  };
  leads: {
    total: number;
  };
  audits: {
    total: number;
    done: number;
    failed: number;
    pending: number;
  };
  emails: {
    total: number;
  };
  queue: {
    pending: number;
    processing: number;
    failed: number;
    dead: number;
  };
}

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    @InjectRepository(Audit) private readonly auditRepo: Repository<Audit>,
    @InjectRepository(OutreachEmail) private readonly outreachRepo: Repository<OutreachEmail>,
    @InjectRepository(WorkflowQueue) private readonly queueRepo: Repository<WorkflowQueue>,
  ) {}

  async getStats(): Promise<AdminStats> {
    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [
      totalUsers,
      usersByPlan,
      newLast7Days,
      newLast30Days,
      totalLeads,
      totalAudits,
      doneAudits,
      failedAudits,
      pendingAudits,
      totalEmails,
      pendingQueue,
      processingQueue,
      failedQueue,
      deadQueue,
    ] = await Promise.all([
      this.userRepo.count(),

      this.userRepo
        .createQueryBuilder('u')
        .select('u.plan_type', 'plan')
        .addSelect('COUNT(*)', 'count')
        .groupBy('u.plan_type')
        .getRawMany<{ plan: string; count: string }>(),

      this.userRepo
        .createQueryBuilder('u')
        .where('u.created_at >= :date', { date: sevenDaysAgo })
        .getCount(),

      this.userRepo
        .createQueryBuilder('u')
        .where('u.created_at >= :date', { date: thirtyDaysAgo })
        .getCount(),

      this.leadRepo.count(),
      this.auditRepo.count(),
      this.auditRepo.count({ where: { status: AuditStatusEntity.DONE } }),
      this.auditRepo.count({ where: { status: AuditStatusEntity.FAILED } }),
      this.auditRepo.count({ where: { status: AuditStatusEntity.PENDING } }),
      this.outreachRepo.count(),

      this.queueRepo.count({ where: { status: QueueStatus.PENDING } }),
      this.queueRepo.count({ where: { status: QueueStatus.PROCESSING } }),
      this.queueRepo.count({ where: { status: QueueStatus.FAILED } }),
      this.queueRepo.count({ where: { status: QueueStatus.DEAD } }),
    ]);

    const byPlan = Object.fromEntries(
      usersByPlan.map((r) => [r.plan, parseInt(r.count, 10)]),
    );

    return {
      users: {
        total: totalUsers,
        byPlan,
        newLast7Days,
        newLast30Days,
      },
      leads: { total: totalLeads },
      audits: {
        total: totalAudits,
        done: doneAudits,
        failed: failedAudits,
        pending: pendingAudits,
      },
      emails: { total: totalEmails },
      queue: {
        pending: pendingQueue,
        processing: processingQueue,
        failed: failedQueue,
        dead: deadQueue,
      },
    };
  }
}
