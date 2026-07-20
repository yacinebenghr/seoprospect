import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lead } from '@/database/entities/lead.entity';
import { LeadActivityLog } from '@/database/entities/lead-activity-log.entity';
import { LeadTag } from '@/database/entities/lead-tag.entity';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';
import { LeadsRepository } from './leads.repository';

@Module({
  imports: [TypeOrmModule.forFeature([Lead, LeadActivityLog, LeadTag])],
  controllers: [LeadsController],
  providers: [LeadsService, LeadsRepository],
  exports: [LeadsService, LeadsRepository],
})
export class LeadsModule {}
