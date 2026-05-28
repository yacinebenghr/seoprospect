import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Lead } from './lead.entity';
import { OutreachEmail } from './outreach-email.entity';

@Entity('inbound_emails')
export class InboundEmail {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'from_email' })
  fromEmail!: string;

  @Column({ name: 'to_email' })
  toEmail!: string;

  @Column()
  subject!: string;

  @Column({ name: 'body_text', nullable: true, type: 'text' })
  bodyText!: string | null;

  @Column({ name: 'body_html', nullable: true, type: 'text' })
  bodyHtml!: string | null;

  @Column({ nullable: true, type: 'varchar' })
  provider!: string | null;

  @Column({ name: 'raw_payload', type: 'jsonb', default: '{}' })
  rawPayload!: Record<string, unknown>;

  @Column({ name: 'matched_lead_id', nullable: true, type: 'uuid' })
  matchedLeadId!: string | null;

  @ManyToOne(() => Lead, { nullable: true })
  @JoinColumn({ name: 'matched_lead_id' })
  matchedLead!: Lead | null;

  @Column({ name: 'matched_outreach_id', nullable: true, type: 'uuid' })
  matchedOutreachId!: string | null;

  @ManyToOne(() => OutreachEmail, { nullable: true })
  @JoinColumn({ name: 'matched_outreach_id' })
  matchedOutreach!: OutreachEmail | null;

  @Column({ default: false })
  processed!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
