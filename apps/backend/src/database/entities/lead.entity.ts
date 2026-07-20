import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { LeadSourceEntity, PipelineStatusEntity } from './enums';
import { User } from './user.entity';
import { Audit } from './audit.entity';
import { Message } from './message.entity';
import { OutreachEmail } from './outreach-email.entity';
import { FollowUp } from './follow-up.entity';
import { PipelineEvent } from './pipeline-event.entity';
import { WorkflowQueue } from './workflow-queue.entity';
import { LeadTag } from './lead-tag.entity';

@Entity('leads')
@Index('idx_leads_user_id', ['userId'])
@Index('idx_leads_user_status', ['userId', 'pipelineStatus'])
@Index('idx_leads_contact_email', ['contactEmail'])
export class Lead {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id' })
  userId!: string;

  @ManyToOne(() => User, (user) => user.leads)
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'company_name' })
  companyName!: string;

  @Column()
  website!: string;

  @Column({ nullable: true, type: 'varchar' })
  niche!: string | null;

  @Column({ nullable: true, type: 'varchar' })
  city!: string | null;

  @Column({ nullable: true, type: 'varchar' })
  country!: string | null;

  @Column({ name: 'contact_name', nullable: true, type: 'varchar' })
  contactName!: string | null;

  @Column({ name: 'contact_email', nullable: true, type: 'varchar' })
  contactEmail!: string | null;

  @Column({ name: 'linkedin_url', nullable: true, type: 'varchar' })
  linkedinUrl!: string | null;

  @Column({ nullable: true, type: 'varchar' })
  phone!: string | null;

  @Column({ nullable: true, type: 'text' })
  notes!: string | null;

  @Column({ type: 'enum', enum: LeadSourceEntity, default: LeadSourceEntity.MANUAL })
  source!: LeadSourceEntity;

  @Column({ name: 'lead_score', type: 'int', default: 0 })
  leadScore!: number;

  @Column({
    name: 'pipeline_status',
    type: 'enum',
    enum: PipelineStatusEntity,
    default: PipelineStatusEntity.NEW,
  })
  pipelineStatus!: PipelineStatusEntity;

  @OneToMany(() => Audit, (audit) => audit.lead)
  audits!: Audit[];

  @OneToMany(() => Message, (message) => message.lead)
  messages!: Message[];

  @OneToMany(() => OutreachEmail, (email) => email.lead)
  outreachEmails!: OutreachEmail[];

  @OneToMany(() => FollowUp, (followUp) => followUp.lead)
  followUps!: FollowUp[];

  @OneToMany(() => PipelineEvent, (event) => event.lead)
  pipelineEvents!: PipelineEvent[];

  @OneToMany(() => WorkflowQueue, (wq) => wq.lead)
  workflowQueues!: WorkflowQueue[];

  @OneToMany(() => LeadTag, (tag) => tag.lead)
  tags!: LeadTag[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
