import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { WorkflowsService } from './workflows.service';
import { N8nClient } from './n8n.client';
import { DirectProcessorService } from './direct-processor.service';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { QueueStatus, WorkflowType } from '@/database/entities/enums';

@Injectable()
export class WorkflowsScheduler {
  private readonly logger = new Logger(WorkflowsScheduler.name);

  constructor(
    private readonly workflowsService: WorkflowsService,
    private readonly n8nClient: N8nClient,
    private readonly directProcessor: DirectProcessorService,
    private readonly dataSource: DataSource,
  ) {}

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
        .limit(10)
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
    } catch (n8nErr) {
      this.logger.warn(
        `n8n unavailable for ${item.workflowType} ${item.id}: ${String(n8nErr)}. Falling back to direct processing.`,
      );
    }

    // Direct processing (no n8n needed)
    try {
      if (item.workflowType === WorkflowType.AUDIT) {
        await this.directProcessor.processAudit(item);
      } else if (item.workflowType === WorkflowType.MESSAGE) {
        await this.directProcessor.processMessage(item);
      } else {
        this.logger.warn(`No direct processor for workflow type: ${item.workflowType}`);
      }
      await this.workflowsService.markDone(item.id);
      this.logger.log(`Processed ${item.workflowType} ${item.id} directly`);
    } catch (directErr) {
      const error = directErr instanceof Error ? directErr.message : String(directErr);
      await this.workflowsService.markFailed(item.id, error);
      this.logger.error(`Direct processing failed for ${item.workflowType} ${item.id}: ${error}`);
    }
  }
}
