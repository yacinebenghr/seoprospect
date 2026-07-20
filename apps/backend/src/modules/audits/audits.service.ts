import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Audit } from '@/database/entities/audit.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { User } from '@/database/entities/user.entity';
import { AuditStatusEntity, QueueStatus, WorkflowType } from '@/database/entities/enums';
import { LeadsRepository } from '@/modules/leads/leads.repository';
import { AppConfig } from '@/config/configuration';
import { AuditIssue, QuickWin } from '@seoprospect/shared';

/**
 * Forme exacte de la réponse du rapport public partagé (`GET /audits/public/:token`).
 * Liste blanche stricte — cette route est accessible sans authentification.
 */
export interface PublicAuditReport {
  id: string;
  seoScore: number | null;
  summary: string | null;
  issues: AuditIssue[];
  quickWins: QuickWin[];
  generatedAt: Date | null;
  createdAt: Date;
  companyName: string;
  website: string;
}

@Injectable()
export class AuditsService {
  constructor(
    @InjectRepository(Audit) private readonly auditRepo: Repository<Audit>,
    @InjectRepository(WorkflowQueue) private readonly queueRepo: Repository<WorkflowQueue>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly leadsRepo: LeadsRepository,
    private readonly config: ConfigService<AppConfig>,
  ) {}

  async runAudit(userId: string, leadId: string): Promise<{ auditId: string; queued: boolean }> {
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) {
      throw new NotFoundException('Lead introuvable.');
    }

    // Enforce daily audit quota
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (user) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);

      const auditsToday = await this.auditRepo
        .createQueryBuilder('a')
        .innerJoin('a.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('a.createdAt >= :today', { today })
        .andWhere('a.createdAt < :tomorrow', { tomorrow })
        .getCount();

      if (auditsToday >= user.auditQuotaDaily) {
        throw new BadRequestException(
          `Quota journalier d'audits atteint (${user.auditQuotaDaily}/jour). Passez à un plan supérieur pour lancer davantage d'audits.`,
        );
      }
    }

    const pending = await this.auditRepo.findOne({
      where: { leadId, status: AuditStatusEntity.PENDING },
    });
    if (pending) {
      throw new BadRequestException('Un audit est déjà en attente pour ce lead.');
    }

    const inProgress = await this.auditRepo.findOne({
      where: { leadId, status: AuditStatusEntity.IN_PROGRESS },
    });
    if (inProgress) {
      throw new BadRequestException('Un audit est déjà en cours pour ce lead.');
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
      throw new NotFoundException('Audit introuvable.');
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

  async generateShareToken(userId: string, auditId: string): Promise<{ shareToken: string; shareUrl: string }> {
    const audit = await this.getAuditById(userId, auditId);

    if (audit.status !== 'DONE') {
      throw new BadRequestException('Seuls les audits terminés peuvent être partagés');
    }

    // Reuse existing token if already shared
    if (audit.shareToken) {
      const frontendUrl = this.config.get('frontendUrl', { infer: true }) ?? 'http://localhost:3000';
      return {
        shareToken: audit.shareToken,
        shareUrl: `${frontendUrl.replace(/\/$/, '')}/audit/${audit.shareToken}`,
      };
    }

    const token = randomBytes(24).toString('base64url');
    audit.shareToken = token;
    await this.auditRepo.save(audit);

    const frontendUrl = this.config.get('frontendUrl', { infer: true }) ?? 'http://localhost:3000';
    return {
      shareToken: token,
      shareUrl: `${frontendUrl.replace(/\/$/, '')}/audit/${token}`,
    };
  }

  /**
   * Révoque le lien de partage d'un audit : le rapport public devient
   * immédiatement inaccessible (deal perdu, envoi par erreur, contenu
   * obsolète…). Un nouveau POST /:id/share regénérera un token différent.
   */
  async revokeShareToken(userId: string, auditId: string): Promise<{ revoked: boolean }> {
    const audit = await this.getAuditById(userId, auditId);

    if (!audit.shareToken) {
      throw new BadRequestException("Cet audit n'a pas de lien de partage actif.");
    }

    audit.shareToken = null;
    await this.auditRepo.save(audit);
    return { revoked: true };
  }

  /**
   * Rapport public (route non authentifiée) — ne retourne QUE les champs
   * destinés au prospect. Ne jamais exposer ici : le lead complet (email de
   * contact, notes internes, userId…), `salesAngle` (argumentaire interne de
   * l'agence), `rawPagespeedData`, `shareToken`, `lastError`.
   */
  async getPublicAuditByToken(token: string): Promise<PublicAuditReport> {
    const audit = await this.auditRepo
      .createQueryBuilder('audit')
      .innerJoinAndSelect('audit.lead', 'lead')
      .where('audit.share_token = :token', { token })
      .andWhere('audit.status = :status', { status: 'DONE' })
      .getOne();

    if (!audit) {
      throw new NotFoundException('Rapport introuvable ou lien expiré');
    }

    return {
      id: audit.id,
      seoScore: audit.seoScore,
      summary: audit.summary,
      issues: audit.issues ?? [],
      quickWins: audit.quickWins ?? [],
      generatedAt: audit.generatedAt,
      createdAt: audit.createdAt,
      companyName: audit.lead.companyName,
      website: audit.lead.website,
    };
  }

  async updateAuditFromCallback(
    auditId: string,
    data: Partial<Audit>,
  ): Promise<Audit> {
    const audit = await this.auditRepo.findOne({ where: { id: auditId } });
    if (!audit) {
      throw new NotFoundException('Audit introuvable.');
    }
    Object.assign(audit, data);
    return this.auditRepo.save(audit);
  }
}
