import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@/database/entities/user.entity';
import { StripeEventRecord } from '@/database/entities/stripe-event.entity';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, StripeEventRecord])],
  controllers: [BillingController],
  providers: [BillingService],
})
export class BillingModule {}
