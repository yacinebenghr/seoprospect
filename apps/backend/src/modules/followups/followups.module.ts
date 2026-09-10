import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { User } from '@/database/entities/user.entity';
import { FollowupsController } from './followups.controller';
import { FollowupsService } from './followups.service';
import { FollowupsScheduler } from './followups.scheduler';

@Module({
  imports: [
    // PipelineModule n'est plus nécessaire ici : l'avancement du pipeline sur
    // relance a été déplacé dans le worker d'envoi (WorkflowsModule), qui est
    // le seul à savoir si l'email est réellement parti.
    TypeOrmModule.forFeature([FollowUp, WorkflowQueue, OutreachEmail, User]),
  ],
  controllers: [FollowupsController],
  providers: [FollowupsService, FollowupsScheduler],
  exports: [FollowupsService],
})
export class FollowupsModule {}
