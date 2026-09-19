import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutreachRecipient } from '@/database/entities/outreach-recipient.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { Lead } from '@/database/entities/lead.entity';
import { User } from '@/database/entities/user.entity';
import { UnsubscribeService } from './unsubscribe.service';
import { UnsubscribeController } from './unsubscribe.controller';

@Module({
  imports: [TypeOrmModule.forFeature([OutreachRecipient, FollowUp, Lead, User])],
  controllers: [UnsubscribeController],
  providers: [UnsubscribeService],
  // Exporté pour ProspectMailerService (module Outreach), qui porte la garde
  // d'envoi — voir prospect-mailer.service.ts.
  exports: [UnsubscribeService],
})
export class UnsubscribeModule {}
