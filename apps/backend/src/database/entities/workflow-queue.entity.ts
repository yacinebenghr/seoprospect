import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { QueueStatus, WorkflowType } from './enums';
import { Lead } from './lead.entity';

@Entity('workflow_queue')
@Index('idx_wq_status_next_attempt', ['status', 'nextAttemptAt'])
export class WorkflowQueue {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_type', type: 'enum', enum: WorkflowType })
  workflowType!: WorkflowType;

  @Column({ name: 'lead_id', nullable: true, type: 'uuid' })
  leadId!: string | null;

  @ManyToOne(() => Lead, (lead) => lead.workflowQueues, { nullable: true })
  @JoinColumn({ name: 'lead_id' })
  lead!: Lead | null;

  @Column({ type: 'jsonb', default: '{}' })
  payload!: Record<string, unknown>;

  @Column({ type: 'enum', enum: QueueStatus, default: QueueStatus.PENDING })
  status!: QueueStatus;

  @Column({ default: 0 })
  attempts!: number;

  @Column({ name: 'max_attempts', default: 3 })
  maxAttempts!: number;

  @Column({ name: 'next_attempt_at', nullable: true, type: 'timestamptz' })
  nextAttemptAt!: Date | null;

  @Column({ name: 'last_error', nullable: true, type: 'text' })
  lastError!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  scheduleNextAttempt(): void {
    this.attempts += 1;
    if (this.attempts >= this.maxAttempts) {
      this.status = QueueStatus.DEAD;
      return;
    }
    this.status = QueueStatus.PENDING;
    const backoffMinutes = Math.pow(2, this.attempts);
    const nextAttempt = new Date();
    nextAttempt.setMinutes(nextAttempt.getMinutes() + backoffMinutes);
    this.nextAttemptAt = nextAttempt;
  }
}
