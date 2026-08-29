import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Lead } from '@/database/entities/lead.entity';
import { PipelineEvent } from '@/database/entities/pipeline-event.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { PipelineController } from './pipeline.controller';
import { PipelineService } from './pipeline.service';
import { RealtimeBroadcastService } from './realtime-broadcast.service';

@Module({
  imports: [TypeOrmModule.forFeature([Lead, PipelineEvent, FollowUp])],
  controllers: [PipelineController],
  providers: [PipelineService, RealtimeBroadcastService],
  exports: [PipelineService, RealtimeBroadcastService],
})
export class PipelineModule {}
