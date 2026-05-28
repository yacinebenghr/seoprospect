import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { DeliveryStatus, FollowUpType } from './enums';
import { Lead } from './lead.entity';
import { Message } from './message.entity';

@Entity('outreach_emails')
export class OutreachEmail {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'lead_id' })
  leadId!: string;

  @ManyToOne(() => Lead, (lead) => lead.outreachEmails)
  @JoinColumn({ name: 'lead_id' })
  lead!: Lead;

  @Column({ name: 'message_id', nullable: true, type: 'uuid' })
  messageId!: string | null;

  @ManyToOne(() => Message, { nullable: true })
  @JoinColumn({ name: 'message_id' })
  message!: Message | null;

  @Column({ type: 'enum', enum: FollowUpType, nullable: true })
  type!: FollowUpType | null;

  @Column()
  subject!: string;

  @Column({ type: 'text' })
  body!: string;

  @Column({ name: 'sent_at', nullable: true, type: 'timestamptz' })
  sentAt!: Date | null;

  @Column({
    name: 'delivery_status',
    type: 'enum',
    enum: DeliveryStatus,
    default: DeliveryStatus.PENDING,
  })
  deliveryStatus!: DeliveryStatus;

  @Column({ name: 'provider_message_id', nullable: true, type: 'varchar' })
  providerMessageId!: string | null;

  @Column({ nullable: true, type: 'varchar' })
  provider!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
