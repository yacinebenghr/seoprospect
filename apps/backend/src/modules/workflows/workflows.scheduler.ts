import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { WorkflowsService } from './workflows.service';
import { N8nClient } from './n8n.client';
import { DirectProcessorService } from './direct-processor.service';
import { RealtimeBroadcastService } from '@/modules/pipeline/realtime-broadcast.service';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { Audit } from '@/database/entities/audit.entity';
import { Lead } from '@/database/entities/lead.entity';
import { Message } from '@/database/entities/message.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import {
  AuditStatusEntity,
  FollowUpStatus,
  MessageStatusEntity,
  QueueStatus,
  WorkflowType,
} from '@/database/entities/enums';

/**
 * Types de workflow dont l'exécution peut être déléguée à n8n.
 *
 * FOLLOWUP en est exclu délibérément — c'est un correctif, pas une
 * simplification.
 *
 * `processItem` marque l'item de file DONE dès que le POST vers n8n répond 200,
 * c'est-à-dire sur l'INTENTION que n8n fasse le travail, pas sur le FAIT qu'il
 * l'ait fait. Pour AUDIT et MESSAGE c'est tenable : le workflow n8n rappelle
 * `/workflows/callback/{audit,message}` et c'est ce callback qui écrit l'état
 * terminal. Pour FOLLOWUP, **ce callback n'existe pas** — ni côté backend
 * (callback.controller.ts n'expose que audit/message/email-sent), ni côté n8n
 * (followup-agent.json se terminait sur un POST vers `/outreach/send` sans
 * jamais rappeler le backend). Conséquence : rien ne faisait jamais passer la
 * relance de SCHEDULED à SENT, donc :
 *   1. `FollowupsService.getDueFollowUps()` la retrouvait échue à chaque tick
 *      (15 min) ; `hasLiveQueueJob()` ne bloque que sur un job PENDING/PROCESSING
 *      et celui-ci était déjà DONE → ré-enqueue, indéfiniment, pour toujours ;
 *   2. le job ré-enqueué repartait vers n8n, qui POSTait `{leadId, messageId}`
 *      sur `/outreach/send` — l'endpoint de l'email INITIAL, protégé par
 *      `JwtAuthGuard` (n8n n'envoie qu'un webhook secret → 401) et de toute
 *      façon bloqué par la garde anti-doublon `alreadySent`. La relance
 *      n'était donc jamais envoyée, et le texte de relance calculé par le
 *      workflow était jeté ;
 *   3. rien n'apparaissait dans l'UI : le Centre de relances affichait
 *      « planifiée » à vie, le pipeline ne bougeait pas, aucune erreur nulle
 *      part. Le pilier « Relances automatisées » du produit ne faisait
 *      silencieusement rien dès que n8n répondait.
 * Ce chemin n'est resté invisible que parce que `N8N_BASE_URL` vaut par défaut
 * `http://localhost:5678` : le POST échoue en ECONNREFUSED et on retombe sur le
 * worker interne. Le jour où n8n tourne pour de bon (il est dans
 * infra/docker-compose.yml), la bascule est silencieuse et totale.
 *
 * Au-delà de ces trois bugs, déléguer FOLLOWUP est structurellement mauvais :
 * `DirectProcessorService.processFollowUp` est le SEUL endroit du produit qui
 * envoie un email à un prospect sans humain dans la boucle, et il porte toutes
 * les protections accumulées session après session — idempotence
 * (`status === SCHEDULED`), réservation de quota sous verrou, vérification MX,
 * refus d'un corps vide, SMTP personnalisé de l'utilisateur, avancement du
 * pipeline seulement après envoi réussi, DEAD → SKIPPED avec raison affichée.
 * Le workflow n8n n'apportait aucune orchestration en échange (il ne faisait
 * que rappeler le backend) : il ne faisait que contourner ces garde-fous. Un
 * envoi automatisé ne doit pas avoir deux implémentations dont une sans filet.
 */
const N8N_DELEGABLE_TYPES: ReadonlySet<WorkflowType> = new Set([
  WorkflowType.AUDIT,
  WorkflowType.MESSAGE,
  WorkflowType.SEND,
]);

@Injectable()
export class WorkflowsScheduler implements OnModuleInit {
  private readonly logger = new Logger(WorkflowsScheduler.name);

  constructor(
    private readonly workflowsService: WorkflowsService,
    private readonly n8nClient: N8nClient,
    private readonly directProcessor: DirectProcessorService,
    private readonly realtime: RealtimeBroadcastService,
    private readonly dataSource: DataSource,
  ) {}

  // On startup: reset items stuck in PROCESSING (e.g. after a crash/restart)
  async onModuleInit(): Promise<void> {
    try {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
      const result = await this.dataSource
        .createQueryBuilder()
        .update(WorkflowQueue)
        .set({ status: QueueStatus.PENDING, nextAttemptAt: null })
        .where('status = :status', { status: QueueStatus.PROCESSING })
        .andWhere('updatedAt < :cutoff', { cutoff: fiveMinutesAgo })
        .execute();

      if (result.affected && result.affected > 0) {
        this.logger.warn(`Recovered ${result.affected} stuck PROCESSING workflow item(s) on startup`);
      }
    } catch (err) {
      this.logger.error('Failed to reset stuck PROCESSING items', err);
    }
  }

  @Cron('*/30 * * * * *')
  async dispatchPendingWorkflows(): Promise<void> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let items: WorkflowQueue[] = [];

    try {
      items = await queryRunner.manager
        .createQueryBuilder(WorkflowQueue, 'wq')
        .setLock('pessimistic_write')
        .where('wq.status = :status', { status: QueueStatus.PENDING })
        .andWhere('(wq.nextAttemptAt IS NULL OR wq.nextAttemptAt <= NOW())')
        .orderBy('wq.createdAt', 'ASC')
        .limit(5)
        .getMany();

      for (const item of items) {
        item.status = QueueStatus.PROCESSING;
        await queryRunner.manager.save(item);
      }

      await queryRunner.commitTransaction();
    } catch (err) {
      await queryRunner.rollbackTransaction();
      this.logger.error('Workflow scheduler transaction failed', err);
      return;
    } finally {
      await queryRunner.release();
    }

    for (const item of items) {
      await this.processItem(item);
    }
  }

  private async processItem(item: WorkflowQueue): Promise<void> {
    // Try n8n first; fall back to direct processing if n8n is unavailable.
    // Les types non délégables (FOLLOWUP) sautent cette étape et vont droit au
    // worker interne — voir N8N_DELEGABLE_TYPES.
    if (N8N_DELEGABLE_TYPES.has(item.workflowType)) {
      try {
        const executionId = await this.n8nClient.dispatch(item.workflowType, {
          ...item.payload,
          queueItemId: item.id,
        });
        await this.workflowsService.markDone(item.id);
        this.logger.debug(`Dispatched ${item.workflowType} via n8n → executionId: ${executionId}`);
        return;
      } catch {
        this.logger.debug(`n8n unavailable for ${item.workflowType} — falling back to direct processing`);
      }
    }

    // Direct processing (no n8n needed)
    try {
      if (item.workflowType === WorkflowType.AUDIT) {
        await this.directProcessor.processAudit(item);
      } else if (item.workflowType === WorkflowType.MESSAGE) {
        await this.directProcessor.processMessage(item);
      } else if (item.workflowType === WorkflowType.FOLLOWUP) {
        await this.directProcessor.processFollowUp(item);
      } else {
        this.logger.warn(`No direct processor for workflow type: ${item.workflowType}`);
      }
      await this.workflowsService.markDone(item.id);
      this.logger.log(`✓ Processed ${item.workflowType} ${item.id} directly`);
    } catch (directErr) {
      const error = directErr instanceof Error ? directErr.message : String(directErr);
      this.logger.error(`✗ Direct processing failed for ${item.workflowType} ${item.id}: ${error}`);
      const updatedItem = await this.workflowsService.markFailed(item.id, error);

      // Mark the linked audit/message as FAILED with the real reason so the UI
      // doesn't silently revert to "nothing happened" or show a generic message.
      if (item.workflowType === WorkflowType.AUDIT) {
        const { auditId, leadId } = item.payload as { auditId?: string; leadId?: string };
        if (auditId) {
          try {
            await this.dataSource
              .createQueryBuilder()
              .update(Audit)
              .set({ status: AuditStatusEntity.FAILED, lastError: error })
              .where('id = :id', { id: auditId })
              .execute();
            // Canal scopé par utilisateur (jamais de canal global : fuite trans-tenant).
            const lead = leadId
              ? await this.dataSource.getRepository(Lead).findOne({ where: { id: leadId } })
              : null;
            if (lead) {
              void this.realtime.broadcast(`user:${lead.userId}:audit-updates`, 'update', {
                id: auditId,
                status: 'FAILED',
                lead_id: leadId,
              });
            }
            if (leadId) void this.realtime.broadcast(`audits:${leadId}`, 'update', { leadId });
          } catch {
            // best-effort
          }
        }
      } else if (item.workflowType === WorkflowType.MESSAGE) {
        const { messageId } = item.payload as { messageId?: string };
        if (messageId) {
          try {
            await this.dataSource
              .createQueryBuilder()
              .update(Message)
              .set({ status: MessageStatusEntity.FAILED, lastError: error })
              .where('id = :id', { id: messageId })
              .execute();
          } catch {
            // best-effort
          }
        }
      } else if (item.workflowType === WorkflowType.FOLLOWUP) {
        // Contrairement à AUDIT/MESSAGE (qui écrasent le statut à chaque tentative,
        // y compris les intermédiaires — un retry réussi réécrit ensuite DONE par-
        // dessus), un FollowUp ne doit PAS être marqué en échec dès la première
        // tentative : processFollowUp() vérifie `status === SCHEDULED` avant d'envoyer
        // (garde anti-double-envoi), donc le marquer prématurément empêcherait tout
        // retry ultérieur — même si l'erreur était transitoire (timeout SMTP...) et
        // que la 2e tentative avec backoff exponentiel aurait réussi.
        // On attend donc que la file ait épuisé ses tentatives (DEAD, cf.
        // WorkflowQueue.scheduleNextAttempt/maxAttempts) avant de rendre l'échec
        // visible. Sans ce garde-fou, followups.service.ts::getDueFollowUps()
        // continue de trouver la relance SCHEDULED à chaque tick (15 min) et
        // ré-enqueue indéfiniment un nouveau job — échec permanent invisible
        // (mauvais identifiants SMTP par ex.) jamais exposé dans le Centre de
        // relances, en boucle silencieuse pour toujours.
        if (updatedItem?.status === QueueStatus.DEAD) {
          const { followUpId } = item.payload as { followUpId?: string };
          if (followUpId) {
            try {
              await this.dataSource
                .createQueryBuilder()
                .update(FollowUp)
                .set({
                  status: FollowUpStatus.SKIPPED,
                  skipReason: `Échec d'envoi après plusieurs tentatives : ${error}`.slice(0, 500),
                })
                .where('id = :id', { id: followUpId })
                .andWhere('status = :status', { status: FollowUpStatus.SCHEDULED })
                .execute();
              this.logger.warn(
                `Follow-up ${followUpId} marked SKIPPED after exhausting retries: ${error}`,
              );
            } catch {
              // best-effort
            }
          }
        }
      }
    }
  }
}
