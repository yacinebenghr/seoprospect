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
import { UnsubscribeModule } from '@/modules/unsubscribe/unsubscribe.module';
import { OutreachController } from './outreach.controller';
import { OutreachService } from './outreach.service';
import { InboundController } from './inbound.controller';
import { InboundService } from './inbound.service';
import { EmailQuotaReservationService } from './email-quota-reservation.service';
import { ProspectMailerService } from './prospect-mailer.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OutreachEmail, FollowUp, InboundEmail, Lead, Message, User]),
    LeadsModule,
    PipelineModule,
    // Pour la garde de désinscription et l'émission des tokens, appliquées par
    // ProspectMailerService sur chaque email de prospection.
    UnsubscribeModule,
  ],
  controllers: [OutreachController, InboundController],
  providers: [
    OutreachService,
    InboundService,
    EmailQuotaReservationService,
    ProspectMailerService,
  ],
  // EmailQuotaReservationService et ProspectMailerService sont exportés pour
  // être réutilisés par WorkflowsModule (DirectProcessorService.processFollowUp)
  // — une seule source de vérité pour le verrouillage/comptage du quota d'une
  // part, pour le dispatch des emails et ses règles transverses (désinscription,
  // pied de page, en-têtes) d'autre part, partagée entre l'envoi initial et les
  // relances automatiques.
  exports: [
    OutreachService,
    InboundService,
    EmailQuotaReservationService,
    ProspectMailerService,
  ],
})
export class OutreachModule {}
