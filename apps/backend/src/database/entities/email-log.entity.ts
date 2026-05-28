import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { OutreachEmail } from './outreach-email.entity';

@Entity('email_logs')
export class EmailLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'outreach_email_id' })
  outreachEmailId!: string;

  @ManyToOne(() => OutreachEmail)
  @JoinColumn({ name: 'outreach_email_id' })
  outreachEmail!: OutreachEmail;

  @Column()
  event!: string;

  @Column({ type: 'jsonb', default: '{}' })
  metadata!: Record<string, unknown>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
