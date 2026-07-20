import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InboundEmail } from '@/database/entities/inbound-email.entity';
import { Lead } from '@/database/entities/lead.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { FollowUpStatus, PipelineStatusEntity, TriggeredByEntity } from '@/database/entities/enums';
import { PipelineService } from '@/modules/pipeline/pipeline.service';

interface InboundEmailData {
  fromEmail: string;
  toEmail: string;
  subject: string;
  bodyText?: string;
  bodyHtml?: string;
  provider: string;
  rawPayload: Record<string, unknown>;
}

@Injectable()
export class InboundService {
  private readonly logger = new Logger(InboundService.name);

  constructor(
    @InjectRepository(InboundEmail) private readonly inboundRepo: Repository<InboundEmail>,
    @InjectRepository(Lead) private readonly leadRepo: Repository<Lead>,
    @InjectRepository(FollowUp) private readonly followUpRepo: Repository<FollowUp>,
    private readonly pipelineService: PipelineService,
  ) {}

  async processInbound(data: InboundEmailData): Promise<InboundEmail> {
    const lead = await this.leadRepo.findOne({
      where: { contactEmail: data.fromEmail },
    });

    const inbound = this.inboundRepo.create({
      fromEmail: data.fromEmail,
      toEmail: data.toEmail,
      subject: data.subject,
      bodyText: data.bodyText,
      bodyHtml: data.bodyHtml,
      provider: data.provider,
      rawPayload: data.rawPayload,
      matchedLeadId: lead?.id ?? null,
      processed: false,
    });
    await this.inboundRepo.save(inbound);

    if (lead) {
      try {
        await this.pipelineService.updateStatus(
          lead.id,
          PipelineStatusEntity.REPLIED,
          TriggeredByEntity.SYSTEM,
          `Inbound reply from ${data.fromEmail}`,
        );

        await this.followUpRepo
          .createQueryBuilder()
          .update(FollowUp)
          .set({ status: FollowUpStatus.CANCELLED, skipReason: 'Le lead a répondu' })
          .where('leadId = :leadId AND status = :status', {
            leadId: lead.id,
            status: FollowUpStatus.SCHEDULED,
          })
          .execute();

        inbound.processed = true;
        await this.inboundRepo.save(inbound);
      } catch (err) {
        this.logger.error('Failed to process inbound email', err);
      }
    }

    return inbound;
  }
}
