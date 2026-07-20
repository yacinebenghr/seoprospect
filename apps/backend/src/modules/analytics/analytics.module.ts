import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lead } from '@/database/entities/lead.entity';
import { Audit } from '@/database/entities/audit.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { User } from '@/database/entities/user.entity';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

@Module({
  imports: [TypeOrmModule.forFeature([Lead, Audit, OutreachEmail, FollowUp, User])],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
