import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ToneEntity } from './enums';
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

  @Column()
  subject!: string;

  @Column({ name: 'first_message', type: 'text' })
  firstMessage!: string;

  @Column({ name: 'follow_up_1', type: 'text' })
  followUp1!: string;

  @Column({ name: 'follow_up_2', type: 'text' })
  followUp2!: string;

  @Column({ name: 'final_follow_up', type: 'text' })
  finalFollowUp!: string;

  @CreateDateColumn({ name: 'generated_at' })
  generatedAt!: Date;
}
