import { Body, Controller, Logger, Post, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WebhookSecretGuard } from '@/common/guards/webhook-secret.guard';
import { Audit } from '@/database/entities/audit.entity';
import { Message } from '@/database/entities/message.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { AuditStatusEntity, DeliveryStatus, PipelineStatusEntity, ToneEntity } from '@/database/entities/enums';
import { PipelineService } from '@/modules/pipeline/pipeline.service';
import { TriggeredByEntity } from '@/database/entities/enums';
import { AuditCallbackDto, EmailSentCallbackDto, MessageCallbackDto } from './dto/callback.dto';
import { AuditIssue, QuickWin } from '@seoprospect/shared';

@Controller('workflows/callback')
@UseGuards(WebhookSecretGuard)
export class CallbackController {
  private readonly logger = new Logger(CallbackController.name);

  constructor(
    @InjectRepository(Audit) private readonly auditRepo: Repository<Audit>,
    @InjectRepository(Message) private readonly messageRepo: Repository<Message>,
    @InjectRepository(OutreachEmail) private readonly outreachRepo: Repository<OutreachEmail>,
    private readonly pipelineService: PipelineService,
  ) {}

  @Post('audit')
  async auditCallback(@Body() dto: AuditCallbackDto): Promise<{ ok: boolean }> {
    const auditId = dto.auditId;
    let audit: Audit | null = null;

    if (auditId) {
      audit = await this.auditRepo.findOne({ where: { id: auditId } });
    }

    if (!audit) {
      audit = await this.auditRepo.findOne({
        where: { leadId: dto.leadId, status: AuditStatusEntity.PENDING },
        order: { createdAt: 'DESC' },
      });
    }

    if (!audit) {
      this.logger.warn(`No pending audit found for lead ${dto.leadId}`);
      return { ok: false };
    }

    audit.workflowRunId = dto.workflowRunId;
    audit.status = dto.status === 'DONE' ? AuditStatusEntity.DONE : AuditStatusEntity.FAILED;

    if (dto.status === 'DONE') {
      audit.seoScore = dto.seoScore ?? null;
      audit.issues = (dto.issues ?? []) as AuditIssue[];
      audit.quickWins = (dto.quickWins ?? []) as QuickWin[];
      audit.salesAngle = dto.salesAngle ?? null;
      audit.summary = dto.summary ?? null;
      audit.rawPagespeedData = dto.rawPagespeedData ?? null;
      audit.generatedAt = new Date();

      await this.pipelineService.updateStatus(
        dto.leadId,
        PipelineStatusEntity.AUDIT_READY,
        TriggeredByEntity.WORKFLOW,
        'Audit completed',
      );
    }

    await this.auditRepo.save(audit);
    return { ok: true };
  }

  @Post('message')
  async messageCallback(@Body() dto: MessageCallbackDto): Promise<{ ok: boolean }> {
    if (dto.status !== 'DONE') {
      this.logger.warn(`Message generation failed for lead ${dto.leadId}`);
      return { ok: false };
    }

    const message = this.messageRepo.create({
      leadId: dto.leadId,
      workflowRunId: dto.workflowRunId,
      tone: (dto.tone as ToneEntity) ?? ToneEntity.PROFESSIONAL,
      subject: dto.subject ?? '',
      firstMessage: dto.firstMessage ?? '',
      followUp1: dto.followUp1 ?? '',
      followUp2: dto.followUp2 ?? '',
      finalFollowUp: dto.finalFollowUp ?? '',
    });
    await this.messageRepo.save(message);

    await this.pipelineService.updateStatus(
      dto.leadId,
      PipelineStatusEntity.MESSAGE_READY,
      TriggeredByEntity.WORKFLOW,
      'Message generated',
    );

    return { ok: true };
  }

  @Post('email-sent')
  async emailSentCallback(@Body() dto: EmailSentCallbackDto): Promise<{ ok: boolean }> {
    if (dto.outreachEmailId) {
      const email = await this.outreachRepo.findOne({ where: { id: dto.outreachEmailId } });
      if (email) {
        email.deliveryStatus = dto.status === 'SENT' ? DeliveryStatus.SENT : DeliveryStatus.BOUNCED;
        if (dto.providerMessageId) {
          email.providerMessageId = dto.providerMessageId;
        }
        await this.outreachRepo.save(email);
      }
    }
    return { ok: true };
  }
}
