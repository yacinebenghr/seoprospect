import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { QueueStatus, WorkflowType } from '@/database/entities/enums';

@Injectable()
export class WorkflowsService {
  constructor(
    @InjectRepository(WorkflowQueue) private readonly queueRepo: Repository<WorkflowQueue>,
  ) {}

  async enqueue(
    type: WorkflowType,
    leadId: string | null,
    payload: Record<string, unknown>,
  ): Promise<WorkflowQueue> {
    const item = this.queueRepo.create({
      workflowType: type,
      leadId,
      payload,
      status: QueueStatus.PENDING,
    });
    return this.queueRepo.save(item);
  }

  async markDone(id: string): Promise<void> {
    await this.queueRepo.update(id, { status: QueueStatus.DONE });
  }

  async markFailed(id: string, error: string): Promise<WorkflowQueue | null> {
    const item = await this.queueRepo.findOne({ where: { id } });
    if (!item) return null;

    item.lastError = error;
    item.scheduleNextAttempt();
    await this.queueRepo.save(item);
    return item;
  }

  async findDueItems(): Promise<WorkflowQueue[]> {
    return this.queueRepo
      .createQueryBuilder('wq')
      .setLock('pessimistic_write')
      .where('wq.status = :status', { status: QueueStatus.PENDING })
      .andWhere('(wq.nextAttemptAt IS NULL OR wq.nextAttemptAt <= NOW())')
      .orderBy('wq.createdAt', 'ASC')
      .limit(10)
      .getMany();
  }
}
