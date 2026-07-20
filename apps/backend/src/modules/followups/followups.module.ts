import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { User } from '@/database/entities/user.entity';
import { PipelineModule } from '@/modules/pipeline/pipeline.module';
import { FollowupsController } from './followups.controller';
import { FollowupsService } from './followups.service';
import { FollowupsScheduler } from './followups.scheduler';

@Module({
  imports: [
    TypeOrmModule.forFeature([FollowUp, WorkflowQueue, OutreachEmail, User]),
    PipelineModule,
  ],
  controllers: [FollowupsController],
  providers: [FollowupsService, FollowupsScheduler],
  exports: [FollowupsService],
})
export class FollowupsModule {}
