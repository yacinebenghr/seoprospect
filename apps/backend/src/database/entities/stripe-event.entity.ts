import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/**
 * Registre des événements webhook Stripe déjà traités (idempotence).
 * La PK est l'ID Stripe (`evt_...`) — un INSERT en conflit signifie que
 * l'événement a déjà été appliqué et doit être ignoré.
 */
@Entity('stripe_events')
export class StripeEventRecord {
  @PrimaryColumn({ type: 'varchar', length: 255 })
  id!: string;

  @Column({ type: 'varchar', length: 100 })
  type!: string;

  @CreateDateColumn({ name: 'processed_at' })
  processedAt!: Date;
}
