import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { MessageStatusEntity, ToneEntity } from './enums';
import { Lead } from './lead.entity';
import { Audit } from './audit.entity';

@Entity('messages')
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'lead_id' })
  leadId!: string;

  @ManyToOne(() => Lead, (lead) => lead.messages)
  @JoinColumn({ name: 'lead_id' })
  lead!: Lead;

  @Column({ name: 'audit_id', nullable: true, type: 'uuid' })
  auditId!: string | null;

  @ManyToOne(() => Audit, { nullable: true })
  @JoinColumn({ name: 'audit_id' })
  audit!: Audit | null;

  @Column({ name: 'workflow_run_id', nullable: true, type: 'varchar' })
  workflowRunId!: string | null;

  @Column({ type: 'enum', enum: ToneEntity, default: ToneEntity.PROFESSIONAL })
  tone!: ToneEntity;

  @Column({ type: 'varchar', default: MessageStatusEntity.PENDING })
  status!: MessageStatusEntity;

  /** Real failure reason (e.g. Claude API error) shown to the user when status is FAILED */
  @Column({ name: 'last_error', nullable: true, type: 'text' })
  lastError!: string | null;

  @Column({ nullable: true, type: 'varchar' })
  subject!: string | null;

  @Column({ name: 'first_message', nullable: true, type: 'text' })
  firstMessage!: string | null;

  @Column({ name: 'follow_up_1', nullable: true, type: 'text' })
  followUp1!: string | null;

  @Column({ name: 'follow_up_2', nullable: true, type: 'text' })
  followUp2!: string | null;

  @Column({ name: 'final_follow_up', nullable: true, type: 'text' })
  finalFollowUp!: string | null;

  @CreateDateColumn({ name: 'generated_at' })
  generatedAt!: Date;
}
