import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Audit } from '@/database/entities/audit.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { User } from '@/database/entities/user.entity';
import { LeadsModule } from '@/modules/leads/leads.module';
import { AuditsController } from './audits.controller';
import { AuditsService } from './audits.service';

@Module({
  imports: [TypeOrmModule.forFeature([Audit, WorkflowQueue, User]), LeadsModule],
  controllers: [AuditsController],
  providers: [AuditsService],
  exports: [AuditsService],
})
export class AuditsModule {}
