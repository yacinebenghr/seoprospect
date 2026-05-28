import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { PipelineStatusEntity, TriggeredByEntity } from './enums';
import { Lead } from './lead.entity';

@Entity('pipeline_events')
export class PipelineEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'lead_id' })
  leadId!: string;

  @ManyToOne(() => Lead, (lead) => lead.pipelineEvents)
  @JoinColumn({ name: 'lead_id' })
  lead!: Lead;

  @Column({ name: 'from_status', type: 'enum', enum: PipelineStatusEntity, nullable: true })
  fromStatus!: PipelineStatusEntity | null;

  @Column({ name: 'to_status', type: 'enum', enum: PipelineStatusEntity })
  toStatus!: PipelineStatusEntity;

  @Column({ name: 'triggered_by', type: 'enum', enum: TriggeredByEntity, default: TriggeredByEntity.USER })
  triggeredBy!: TriggeredByEntity;

  @Column({ nullable: true, type: 'text' })
  notes!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
