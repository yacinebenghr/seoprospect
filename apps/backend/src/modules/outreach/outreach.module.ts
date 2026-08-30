import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { InboundEmail } from '@/database/entities/inbound-email.entity';
import { Lead } from '@/database/entities/lead.entity';
import { Message } from '@/database/entities/message.entity';
import { User } from '@/database/entities/user.entity';
import { LeadsModule } from '@/modules/leads/leads.module';
import { PipelineModule } from '@/modules/pipeline/pipeline.module';
import { OutreachController } from './outreach.controller';
import { OutreachService } from './outreach.service';
import { InboundController } from './inbound.controller';
import { InboundService } from './inbound.service';
import { EmailQuotaReservationService } from './email-quota-reservation.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OutreachEmail, FollowUp, InboundEmail, Lead, Message, User]),
    LeadsModule,
    PipelineModule,
  ],
  controllers: [OutreachController, InboundController],
  providers: [OutreachService, InboundService, EmailQuotaReservationService],
  // EmailQuotaReservationService est exporté pour être réutilisé par
  // WorkflowsModule (DirectProcessorService.processFollowUp) — voir son
  // JSDoc pour le raisonnement (une seule source de vérité pour le
  // verrouillage/comptage du quota d'emails, partagée entre l'envoi initial
  // et les relances automatiques).
  exports: [OutreachService, InboundService, EmailQuotaReservationService],
})
export class OutreachModule {}
