import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { PlanType } from './enums';
import { Lead } from './lead.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true })
  email!: string;

  @Column({ name: 'password_hash' })
  passwordHash!: string;

  @Column({ name: 'full_name' })
  fullName!: string;

  @Column({ name: 'plan_type', type: 'enum', enum: PlanType, default: PlanType.FREE })
  planType!: PlanType;

  @Column({ name: 'audit_quota_daily', default: 10 })
  auditQuotaDaily!: number;

  @Column({ name: 'email_quota_daily', default: 30 })
  emailQuotaDaily!: number;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @Column({ name: 'reset_token', nullable: true, type: 'varchar' })
  resetToken!: string | null;

  @Column({ name: 'reset_token_expires_at', nullable: true, type: 'timestamptz' })
  resetTokenExpiresAt!: Date | null;

  // Optional custom SMTP — Starter+ plan feature. NULL = use system SendGrid.
  @Column({ name: 'smtp_host', nullable: true, type: 'varchar' })
  smtpHost!: string | null;

  @Column({ name: 'smtp_port', nullable: true, type: 'integer' })
  smtpPort!: number | null;

  @Column({ name: 'smtp_user', nullable: true, type: 'varchar' })
  smtpUser!: string | null;

  @Column({ name: 'smtp_pass', nullable: true, type: 'varchar' })
  smtpPass!: string | null;

  @Column({ name: 'smtp_from', nullable: true, type: 'varchar' })
  smtpFrom!: string | null;

  // Stripe billing (GAP-06). NULL = user has never gone through checkout.
  @Column({ name: 'stripe_customer_id', nullable: true, type: 'varchar' })
  stripeCustomerId!: string | null;

  @Column({ name: 'stripe_subscription_id', nullable: true, type: 'varchar' })
  stripeSubscriptionId!: string | null;

  @OneToMany(() => Lead, (lead) => lead.user)
  leads!: Lead[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
