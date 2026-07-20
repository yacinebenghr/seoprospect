import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { WorkflowsService } from './workflows.service';
import { N8nClient } from './n8n.client';
import { DirectProcessorService } from './direct-processor.service';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { Audit } from '@/database/entities/audit.entity';
import { Message } from '@/database/entities/message.entity';
import { AuditStatusEntity, MessageStatusEntity, QueueStatus, WorkflowType } from '@/database/entities/enums';

@Injectable()
export class WorkflowsScheduler implements OnModuleInit {
  private readonly logger = new Logger(WorkflowsScheduler.name);

  constructor(
    private readonly workflowsService: WorkflowsService,
    private readonly n8nClient: N8nClient,
    private readonly directProcessor: DirectProcessorService,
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
      await this.workflowsService.markFailed(item.id, error);

      // Mark the linked audit/message as FAILED with the real reason so the UI
      // doesn't silently revert to "nothing happened" or show a generic message.
      if (item.workflowType === WorkflowType.AUDIT) {
        const { auditId } = item.payload as { auditId?: string };
        if (auditId) {
          try {
            await this.dataSource
              .createQueryBuilder()
              .update(Audit)
              .set({ status: AuditStatusEntity.FAILED, lastError: error })
              .where('id = :id', { id: auditId })
              .execute();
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
      }
    }
  }
}
