import {
  Entity,
  Column,
  Index,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { AuditStatusEntity } from './enums';
import { Lead } from './lead.entity';
import { AuditIssue, QuickWin } from '@seoprospect/shared';

@Entity('audits')
export class Audit {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'lead_id' })
  leadId!: string;

  @ManyToOne(() => Lead, (lead) => lead.audits)
  @JoinColumn({ name: 'lead_id' })
  lead!: Lead;

  @Column({ name: 'workflow_run_id', nullable: true, type: 'varchar' })
  workflowRunId!: string | null;

  @Column({ name: 'seo_score', nullable: true, type: 'int' })
  seoScore!: number | null;

  @Column({ type: 'jsonb', default: '[]' })
  issues!: AuditIssue[];

  @Column({ name: 'quick_wins', type: 'jsonb', default: '[]' })
  quickWins!: QuickWin[];

  @Column({ name: 'sales_angle', nullable: true, type: 'text' })
  salesAngle!: string | null;

  @Column({ nullable: true, type: 'text' })
  summary!: string | null;

  @Column({ name: 'raw_pagespeed_data', nullable: true, type: 'jsonb' })
  rawPagespeedData!: Record<string, unknown> | null;

  @Column({ type: 'enum', enum: AuditStatusEntity, default: AuditStatusEntity.PENDING })
  status!: AuditStatusEntity;

  /** Real failure reason (e.g. Claude API error) shown to the user instead of a generic message */
  @Column({ name: 'last_error', nullable: true, type: 'text' })
  lastError!: string | null;

  @Column({ name: 'generated_at', nullable: true, type: 'timestamptz' })
  generatedAt!: Date | null;

  /** Signed token for public read-only sharing — null means not shared yet */
  @Index('idx_audits_share_token', { unique: true, sparse: true })
  @Column({ name: 'share_token', nullable: true, type: 'varchar', unique: true })
  shareToken!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
