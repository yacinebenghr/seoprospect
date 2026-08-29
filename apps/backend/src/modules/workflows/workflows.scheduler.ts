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
    // Try n8n first; fall back to direct processing if n8n is unavailable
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
