import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Lead } from '@/database/entities/lead.entity';
import { PipelineEvent } from '@/database/entities/pipeline-event.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import {
  FollowUpStatus,
  PipelineStatusEntity,
  TriggeredByEntity,
} from '@/database/entities/enums';
import { KanbanBoard } from '@seoprospect/shared';
import { RealtimeBroadcastService } from './realtime-broadcast.service';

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

// Statuts au-delà desquels relancer n'a plus de sens : le lead a répondu ou le
// dossier est clos. Les relances encore planifiées sont annulées automatiquement
// (avant : elles restaient affichées comme "planifiées" dans le centre de
// relances jusqu'à leur date d'envoi, puis étaient skippées in extremis — l'UI
// promettait déjà cette annulation, elle est maintenant réelle et immédiate).
const NO_MORE_FOLLOWUPS_STATUSES: PipelineStatusEntity[] = [
  PipelineStatusEntity.REPLIED,
  PipelineStatusEntity.CALL_BOOKED,
  PipelineStatusEntity.PROPOSAL_SENT,
  PipelineStatusEntity.WON,
  PipelineStatusEntity.LOST,
];

@Injectable()
export class PipelineService {
  private readonly logger = new Logger(PipelineService.name);

  constructor(
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    @InjectRepository(PipelineEvent) private readonly eventRepo: Repository<PipelineEvent>,
    @InjectRepository(FollowUp) private readonly followUpRepo: Repository<FollowUp>,
    private readonly realtime: RealtimeBroadcastService,
  ) {}

  async updateStatus(
    leadId: string,
    newStatus: PipelineStatusEntity,
    triggeredBy: TriggeredByEntity = TriggeredByEntity.USER,
    notes?: string,
  ): Promise<Lead> {
    const lead = await this.leadRepo.findOne({ where: { id: leadId } });
    if (!lead) {
      throw new NotFoundException('Lead introuvable.');
    }
    return this.applyStatusChange(lead, newStatus, triggeredBy, notes);
  }

  /** Cœur du changement de statut — le lead est déjà chargé (et son ownership vérifié par l'appelant). */
  private async applyStatusChange(
    lead: Lead,
    newStatus: PipelineStatusEntity,
    triggeredBy: TriggeredByEntity,
    notes?: string,
  ): Promise<Lead> {
    const leadId = lead.id;
    const fromStatus = lead.pipelineStatus;

    // No-op: dropping a card back into its own column (or any other same-status
    // update) must not create a spurious pipeline event.
    if (fromStatus === newStatus) {
      return lead;
    }

    // Automated transitions (SYSTEM/WORKFLOW) must never regress a lead's progress —
    // e.g. a stale queued follow-up shouldn't downgrade a lead that has already replied.
    // A human dragging a card on the Kanban board, however, is making a deliberate
    // correction and must be free to move it in either direction — silently ignoring
    // that action (as this used to do) just makes the card "snap back" with no
    // explanation, which looks like a broken board.
    if (triggeredBy !== TriggeredByEntity.USER) {
      const fromIdx = STATUS_ORDER.indexOf(fromStatus);
      const toIdx = STATUS_ORDER.indexOf(newStatus);
      if (toIdx < fromIdx && newStatus !== PipelineStatusEntity.LOST) {
        return lead;
      }
    }

    lead.pipelineStatus = newStatus;
    await this.leadRepo.save(lead);

    // Fire-and-forget: don't make the caller (a background worker, or a user's
    // Kanban drag) wait on the Supabase round-trip.
    // (Audit DONE/FAILED broadcasts happen where the Audit entity itself is
    // loaded — direct-processor/workflows.scheduler/callback.controller —
    // since the Sidebar's audit-update handler needs the audit id + status,
    // neither of which is available here.)
    // Canal scopé par utilisateur : un canal global (« lead-replied ») serait
    // écoutable par n'importe quel client connaissant l'URL Supabase + la clé
    // anon → fuite trans-tenant (noms d'entreprises d'autres comptes).
    if (newStatus === PipelineStatusEntity.REPLIED) {
      void this.realtime.broadcast(`user:${lead.userId}:lead-replied`, 'update', {
        id: lead.id,
        companyName: lead.companyName,
        website: lead.website,
        pipelineStatus: newStatus,
      });
    }

    const event = this.eventRepo.create({
      leadId,
      fromStatus,
      toStatus: newStatus,
      triggeredBy,
      notes: notes ?? null,
    });
    await this.eventRepo.save(event);

    // Le lead a répondu / est clos : annuler ses relances encore planifiées.
    // Best-effort — un échec ici ne doit pas faire échouer le changement de statut.
    if (NO_MORE_FOLLOWUPS_STATUSES.includes(newStatus)) {
      try {
        const result = await this.followUpRepo
          .createQueryBuilder()
          .update(FollowUp)
          .set({
            status: FollowUpStatus.CANCELLED,
            skipReason: 'Annulée automatiquement — le lead a répondu ou le dossier est clos',
          })
          .where('leadId = :leadId AND status = :status', {
            leadId,
            status: FollowUpStatus.SCHEDULED,
          })
          .execute();
        if (result.affected && result.affected > 0) {
          this.logger.log(
            `Cancelled ${result.affected} scheduled follow-up(s) for lead ${leadId} (moved to ${newStatus})`,
          );
        }
      } catch (err) {
        this.logger.error(`Failed to auto-cancel follow-ups for lead ${leadId}`, err);
      }
    }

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
      throw new NotFoundException('Lead introuvable.');
    }
    // Le lead est déjà chargé avec le filtre ownership — pas de second findOne.
    return this.applyStatusChange(lead, newStatus, TriggeredByEntity.USER, notes);
  }

  // Le Kanban n'a jamais eu de borne : chaque ouverture de page chargeait TOUS
  // les leads de l'utilisateur, y compris les WON/LOST clos depuis des mois —
  // un compte actif depuis longtemps voit ce nombre grossir indéfiniment alors
  // que les colonnes réellement utiles (NEW → PROPOSAL_SENT) restent petites.
  // Signalé comme dette de perf non résolue sur de nombreuses sessions.
  // Bornée aux 1000 leads les plus récemment modifiés (déjà l'ordre de tri
  // existant) : les colonnes actives restent complètes en pratique (un lead
  // touché récemment remonte toujours en tête), et le cas tronqué est rendu
  // visible plutôt que silencieux — même principe que le badge "200 plus
  // récents" du tableau utilisateurs du Panel Admin.
  private static readonly KANBAN_LEAD_LIMIT = 1000;

  async getKanban(userId: string): Promise<KanbanBoard> {
    const [leads, totalLeadsCount] = await Promise.all([
      this.leadRepo.find({
        where: { userId },
        order: { updatedAt: 'DESC' },
        take: PipelineService.KANBAN_LEAD_LIMIT,
      }),
      this.leadRepo.count({ where: { userId } }),
    ]);
    const truncated = totalLeadsCount > leads.length;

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

    return { columns, truncated, totalLeadsCount };
  }

  async getTimeline(userId: string, leadId: string): Promise<PipelineEvent[]> {
    const lead = await this.leadRepo.findOne({ where: { id: leadId, userId } });
    if (!lead) {
      throw new NotFoundException('Lead introuvable.');
    }

    return this.eventRepo.find({
      where: { leadId },
      order: { createdAt: 'DESC' },
    });
  }
}
