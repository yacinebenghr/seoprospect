import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from './user.entity';

@Entity('message_templates')
export class MessageTemplate {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id' })
  userId!: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column()
  name!: string;

  @Column({ nullable: true, type: 'varchar' })
  tone!: string | null;

  @Column({ nullable: true, type: 'varchar' })
  subject!: string | null;

  @Column({ name: 'first_message', nullable: true, type: 'text' })
  firstMessage!: string | null;

  @Column({ name: 'follow_up_1', nullable: true, type: 'text' })
  followUp1!: string | null;

  @Column({ name: 'follow_up_2', nullable: true, type: 'text' })
  followUp2!: string | null;

  @Column({ name: 'final_follow_up', nullable: true, type: 'text' })
  finalFollowUp!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
