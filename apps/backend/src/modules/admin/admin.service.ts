import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '@/database/entities/user.entity';
import { Lead } from '@/database/entities/lead.entity';
import { Audit } from '@/database/entities/audit.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { AuditStatusEntity, QueueStatus } from '@/database/entities/enums';

/**
 * Ligne du tableau utilisateurs du panel admin. Liste blanche stricte :
 * ne JAMAIS exposer ici passwordHash, resetToken, smtpPass ni les
 * identifiants Stripe — la route est réservée aux admins mais le principe
 * de moindre exposition s'applique quand même.
 */
export interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  planType: string;
  isActive: boolean;
  createdAt: Date;
  leadCount: number;
  auditCount: number;
  emailCount: number;
  lastActivityAt: Date | null;
}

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

  /**
   * Liste des utilisateurs avec leur activité agrégée (leads, audits DONE,
   * emails envoyés, dernière activité). Une seule requête : les compteurs
   * sont des sous-requêtes corrélées, pas de N+1. Limitée aux 200 comptes
   * les plus récents — suffisant pour l'usage ops actuel.
   */
  async getUsers(): Promise<AdminUserRow[]> {
    const rows = await this.userRepo
      .createQueryBuilder('u')
      .select('u.id', 'id')
      .addSelect('u.email', 'email')
      .addSelect('u.full_name', 'fullName')
      .addSelect('u.plan_type', 'planType')
      .addSelect('u.is_active', 'isActive')
      .addSelect('u.created_at', 'createdAt')
      .addSelect('(SELECT COUNT(*) FROM leads l WHERE l.user_id = u.id)', 'leadCount')
      .addSelect(
        '(SELECT COUNT(*) FROM audits a INNER JOIN leads la ON la.id = a.lead_id WHERE la.user_id = u.id AND a.status = :auditDone)',
        'auditCount',
      )
      .addSelect(
        '(SELECT COUNT(*) FROM outreach_emails o INNER JOIN leads lo ON lo.id = o.lead_id WHERE lo.user_id = u.id)',
        'emailCount',
      )
      // La dernière modification d'un lead est le meilleur proxy d'activité
      // disponible sans table de sessions (drag Kanban, audit, envoi… tout
      // met à jour updated_at du lead concerné).
      .addSelect('(SELECT MAX(lu.updated_at) FROM leads lu WHERE lu.user_id = u.id)', 'lastActivityAt')
      .setParameter('auditDone', AuditStatusEntity.DONE)
      .orderBy('u.created_at', 'DESC')
      .limit(200)
      .getRawMany<{
        id: string;
        email: string;
        fullName: string;
        planType: string;
        isActive: boolean;
        createdAt: Date;
        leadCount: string;
        auditCount: string;
        emailCount: string;
        lastActivityAt: Date | null;
      }>();

    return rows.map((r) => ({
      id: r.id,
      email: r.email,
      fullName: r.fullName,
      planType: r.planType,
      isActive: r.isActive,
      createdAt: r.createdAt,
      leadCount: parseInt(r.leadCount, 10),
      auditCount: parseInt(r.auditCount, 10),
      emailCount: parseInt(r.emailCount, 10),
      lastActivityAt: r.lastActivityAt,
    }));
  }
}
