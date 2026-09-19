import { join } from 'path';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import configuration, { AppConfig } from './config/configuration';

import { User } from './database/entities/user.entity';
import { Lead } from './database/entities/lead.entity';
import { Audit } from './database/entities/audit.entity';
import { Message } from './database/entities/message.entity';
import { WorkflowQueue } from './database/entities/workflow-queue.entity';
import { OutreachEmail } from './database/entities/outreach-email.entity';
import { FollowUp } from './database/entities/follow-up.entity';
import { PipelineEvent } from './database/entities/pipeline-event.entity';
import { EmailLog } from './database/entities/email-log.entity';
import { InboundEmail } from './database/entities/inbound-email.entity';
import { MessageTemplate } from './database/entities/message-template.entity';
import { LeadActivityLog } from './database/entities/lead-activity-log.entity';
import { LeadTag } from './database/entities/lead-tag.entity';
import { StripeEventRecord } from './database/entities/stripe-event.entity';
import { OutreachRecipient } from './database/entities/outreach-recipient.entity';

import { AuthModule } from './modules/auth/auth.module';
import { LeadsModule } from './modules/leads/leads.module';
import { AuditsModule } from './modules/audits/audits.module';
import { MessagesModule } from './modules/messages/messages.module';
import { OutreachModule } from './modules/outreach/outreach.module';
import { FollowupsModule } from './modules/followups/followups.module';
import { PipelineModule } from './modules/pipeline/pipeline.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AdminModule } from './modules/admin/admin.module';
import { BillingModule } from './modules/billing/billing.module';
import { UnsubscribeModule } from './modules/unsubscribe/unsubscribe.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // `nest start` runs with cwd = apps/backend, but the monorepo's single
      // .env lives at the repo root — without this, dotenv silently loads
      // nothing (or a stale local copy) and every key here appears unset.
      envFilePath: join(process.cwd(), '..', '..', '.env'),
      load: [configuration],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig>) => ({
        type: 'postgres',
        url: config.get('database', { infer: true })?.url,
        entities: [
          User,
          Lead,
          Audit,
          Message,
          WorkflowQueue,
          OutreachEmail,
          FollowUp,
          PipelineEvent,
          EmailLog,
          InboundEmail,
          MessageTemplate,
          LeadActivityLog,
          LeadTag,
          StripeEventRecord,
          OutreachRecipient,
        ],
        synchronize: false,
        autoLoadEntities: true,
        logging: process.env['NODE_ENV'] === 'development',
      }),
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        // Default limit for all routes; auth endpoints override this below
        ttl: 60_000,
        limit: 100,
      },
    ]),
    AuthModule,
    LeadsModule,
    AuditsModule,
    MessagesModule,
    OutreachModule,
    FollowupsModule,
    PipelineModule,
    WorkflowsModule,
    AnalyticsModule,
    AdminModule,
    BillingModule,
    UnsubscribeModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
