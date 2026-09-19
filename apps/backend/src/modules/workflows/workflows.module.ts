import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { Audit } from '@/database/entities/audit.entity';
import { Message } from '@/database/entities/message.entity';
import { Lead } from '@/database/entities/lead.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { User } from '@/database/entities/user.entity';
import { PipelineModule } from '@/modules/pipeline/pipeline.module';
import { LeadsModule } from '@/modules/leads/leads.module';
import { OutreachModule } from '@/modules/outreach/outreach.module';
import { WorkflowsService } from './workflows.service';
import { WorkflowsScheduler } from './workflows.scheduler';
import { N8nClient } from './n8n.client';
import { CallbackController } from './callback.controller';
import { DirectProcessorService } from './direct-processor.service';
import { OrphanReaperService } from './orphan-reaper.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([WorkflowQueue, Audit, Message, Lead, OutreachEmail, FollowUp, User]),
    PipelineModule,
    LeadsModule,
    // Pour EmailQuotaReservationService et ProspectMailerService, réutilisés
    // par DirectProcessorService.processFollowUp — voir
    // email-quota-reservation.service.ts et prospect-mailer.service.ts.
    OutreachModule,
  ],
  controllers: [CallbackController],
  providers: [
    WorkflowsService,
    WorkflowsScheduler,
    N8nClient,
    DirectProcessorService,
    OrphanReaperService,
  ],
  exports: [WorkflowsService, N8nClient],
})
export class WorkflowsModule {}
