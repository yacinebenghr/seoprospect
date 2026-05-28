import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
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

import { AuthModule } from './modules/auth/auth.module';
import { LeadsModule } from './modules/leads/leads.module';
import { AuditsModule } from './modules/audits/audits.module';
import { MessagesModule } from './modules/messages/messages.module';
import { OutreachModule } from './modules/outreach/outreach.module';
import { FollowupsModule } from './modules/followups/followups.module';
import { PipelineModule } from './modules/pipeline/pipeline.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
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
        ],
        synchronize: false,
        autoLoadEntities: true,
        logging: process.env['NODE_ENV'] === 'development',
      }),
    }),
    ScheduleModule.forRoot(),
    AuthModule,
    LeadsModule,
    AuditsModule,
    MessagesModule,
    OutreachModule,
    FollowupsModule,
    PipelineModule,
    WorkflowsModule,
    AnalyticsModule,
  ],
})
export class AppModule {}
