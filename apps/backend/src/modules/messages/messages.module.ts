import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Message } from '@/database/entities/message.entity';
import { MessageTemplate } from '@/database/entities/message-template.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { User } from '@/database/entities/user.entity';
import { Audit } from '@/database/entities/audit.entity';
import { LeadsModule } from '@/modules/leads/leads.module';
import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';

@Module({
  imports: [TypeOrmModule.forFeature([Message, MessageTemplate, WorkflowQueue, User, Audit]), LeadsModule],
  controllers: [MessagesController],
  providers: [MessagesService],
  exports: [MessagesService],
})
export class MessagesModule {}
