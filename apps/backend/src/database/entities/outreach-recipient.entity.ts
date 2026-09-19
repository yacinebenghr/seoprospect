import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';

/**
 * Registre des destinataires d'un expéditeur, et support de leur
 * désinscription — voir migration V30 pour le raisonnement complet.
 *
 * Une ligne existe dès le premier email envoyé à ce couple
 * (expéditeur, destinataire) ; `unsubscribedAt` non nul signifie « ne plus
 * jamais écrire à cette adresse pour cet expéditeur ».
 */
@Entity('outreach_recipients')
@Index('idx_outreach_recipients_token', ['unsubscribeToken'], { unique: true })
export class OutreachRecipient {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  /**
   * Stocké tel que saisi ; l'unicité et les recherches passent par
   * `LOWER(email)` (index de V30), jamais par une comparaison brute.
   */
  @Column()
  email!: string;

  @Column({ name: 'unsubscribe_token' })
  unsubscribeToken!: string;

  @Column({ name: 'unsubscribed_at', nullable: true, type: 'timestamptz' })
  unsubscribedAt!: Date | null;

  @Column({ name: 'unsubscribe_reason', nullable: true, type: 'text' })
  unsubscribeReason!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
