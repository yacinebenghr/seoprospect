import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import fetch from 'node-fetch';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { InboundEmail } from '@/database/entities/inbound-email.entity';
import { Lead } from '@/database/entities/lead.entity';
import { Message } from '@/database/entities/message.entity';
import {
  DeliveryStatus,
  FollowUpStatus,
  FollowUpType,
  PipelineStatusEntity,
} from '@/database/entities/enums';
import { LeadsRepository } from '@/modules/leads/leads.repository';
import { AppConfig } from '@/config/configuration';
import { PipelineService } from '@/modules/pipeline/pipeline.service';
import { TriggeredByEntity } from '@/database/entities/enums';

@Injectable()
export class OutreachService {
  constructor(
    @InjectRepository(OutreachEmail) private readonly outreachRepo: Repository<OutreachEmail>,
    @InjectRepository(FollowUp) private readonly followUpRepo: Repository<FollowUp>,
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    @InjectRepository(Message) private readonly messageRepo: Repository<Message>,
    private readonly leadsRepo: LeadsRepository,
    private readonly config: ConfigService<AppConfig>,
    private readonly pipelineService: PipelineService,
  ) {}

  async sendEmail(userId: string, leadId: string, messageId: string): Promise<OutreachEmail> {
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) {
      throw new NotFoundException('Lead not found');
    }

    if (!lead.contactEmail) {
      throw new BadRequestException('Lead has no contact email');
    }

    const message = await this.messageRepo.findOne({ where: { id: messageId } });
    if (!message) {
      throw new NotFoundException('Message not found');
    }

    const sg = this.config.get('sendgrid', { infer: true });
    if (!sg?.apiKey) {
      throw new InternalServerErrorException('SendGrid not configured');
    }

    const payload = {
      personalizations: [{ to: [{ email: lead.contactEmail }] }],
      from: { email: sg.fromEmail },
      subject: message.subject,
      content: [{ type: 'text/plain', value: message.firstMessage }],
    };

    const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new InternalServerErrorException('Failed to send email via SendGrid');
    }

    const providerMessageId = response.headers.get('x-message-id') ?? undefined;

    const outreachEmail = this.outreachRepo.create({
      leadId,
      messageId,
      subject: message.subject,
      body: message.firstMessage,
      sentAt: new Date(),
      deliveryStatus: DeliveryStatus.SENT,
      providerMessageId,
      provider: 'sendgrid',
    });
    await this.outreachRepo.save(outreachEmail);

    await this.pipelineService.updateStatus(
      leadId,
      PipelineStatusEntity.SENT,
      TriggeredByEntity.SYSTEM,
      'Email sent',
    );

    await this.scheduleFollowUps(leadId, messageId);

    return outreachEmail;
  }

  private async scheduleFollowUps(leadId: string, messageId: string): Promise<void> {
    const now = new Date();

    const followUpDays = [
      { type: FollowUpType.FOLLOWUP_1, days: 3 },
      { type: FollowUpType.FOLLOWUP_2, days: 7 },
      { type: FollowUpType.FINAL, days: 14 },
    ];

    const followUps = followUpDays.map(({ type, days }) => {
      const scheduledAt = new Date(now);
      scheduledAt.setDate(scheduledAt.getDate() + days);
      return this.followUpRepo.create({
        leadId,
        messageId,
        type,
        scheduledAt,
        status: FollowUpStatus.SCHEDULED,
      });
    });

    await this.followUpRepo.save(followUps);
  }
}
