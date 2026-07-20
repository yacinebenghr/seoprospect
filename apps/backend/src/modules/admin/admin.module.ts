import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@/database/entities/user.entity';
import { Lead } from '@/database/entities/lead.entity';
import { Audit } from '@/database/entities/audit.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AdminGuard } from '@/common/guards/admin.guard';

@Module({
  imports: [TypeOrmModule.forFeature([User, Lead, Audit, OutreachEmail, WorkflowQueue])],
  controllers: [AdminController],
  providers: [AdminService, AdminGuard],
})
export class AdminModule {}
