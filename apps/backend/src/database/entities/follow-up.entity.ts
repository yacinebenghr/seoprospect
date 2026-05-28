import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { FollowUpStatus, FollowUpType } from './enums';
import { Lead } from './lead.entity';
import { Message } from './message.entity';

@Entity('follow_ups')
export class FollowUp {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'lead_id' })
  leadId!: string;

  @ManyToOne(() => Lead, (lead) => lead.followUps)
  @JoinColumn({ name: 'lead_id' })
  lead!: Lead;

  @Column({ name: 'message_id', nullable: true, type: 'uuid' })
  messageId!: string | null;

  @ManyToOne(() => Message, { nullable: true })
  @JoinColumn({ name: 'message_id' })
  message!: Message | null;

  @Column({ type: 'enum', enum: FollowUpType })
  type!: FollowUpType;

  @Column({ name: 'scheduled_at', type: 'timestamptz' })
  scheduledAt!: Date;

  @Column({ name: 'executed_at', nullable: true, type: 'timestamptz' })
  executedAt!: Date | null;

  @Column({ type: 'enum', enum: FollowUpStatus, default: FollowUpStatus.SCHEDULED })
  status!: FollowUpStatus;

  @Column({ name: 'skip_reason', nullable: true, type: 'varchar' })
  skipReason!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
