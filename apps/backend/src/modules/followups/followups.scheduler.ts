import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { FollowupsService } from './followups.service';

@Injectable()
export class FollowupsScheduler {
  private readonly logger = new Logger(FollowupsScheduler.name);

  constructor(private readonly followupsService: FollowupsService) {}

  @Cron('*/15 * * * *')
  async processScheduledFollowUps(): Promise<void> {
    this.logger.debug('Processing scheduled follow-ups');

    const dueFollowUps = await this.followupsService.getDueFollowUps();
    this.logger.debug(`Found ${dueFollowUps.length} due follow-ups`);

    for (const followUp of dueFollowUps) {
      try {
        await this.followupsService.processFollowUp(followUp.id);
      } catch (err) {
        this.logger.error(`Failed to process follow-up ${followUp.id}`, err);
      }
    }
  }
}
