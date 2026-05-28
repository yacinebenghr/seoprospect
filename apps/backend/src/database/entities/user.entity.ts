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

  @OneToMany(() => Lead, (lead) => lead.user)
  leads!: Lead[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
