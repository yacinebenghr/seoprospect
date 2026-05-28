import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Message } from '@/database/entities/message.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { QueueStatus, WorkflowType } from '@/database/entities/enums';
import { LeadsRepository } from '@/modules/leads/leads.repository';
import { GenerateMessageDto } from './dto/message.dto';

@Injectable()
export class MessagesService {
  constructor(
    @InjectRepository(Message) private readonly messageRepo: Repository<Message>,
    @InjectRepository(WorkflowQueue) private readonly queueRepo: Repository<WorkflowQueue>,
    private readonly leadsRepo: LeadsRepository,
  ) {}

  async generateMessage(
    userId: string,
    dto: GenerateMessageDto,
  ): Promise<{ queued: boolean; message: string }> {
    const lead = await this.leadsRepo.findByIdAndUserId(dto.leadId, userId);
    if (!lead) {
      throw new NotFoundException('Lead not found');
    }

    const queueItem = this.queueRepo.create({
      workflowType: WorkflowType.MESSAGE,
      leadId: dto.leadId,
      payload: {
        leadId: dto.leadId,
        auditId: dto.auditId ?? null,
        tone: dto.tone,
      },
      status: QueueStatus.PENDING,
    });
    await this.queueRepo.save(queueItem);

    return { queued: true, message: 'Message generation queued' };
  }

  async getMessageById(userId: string, messageId: string): Promise<Message> {
    const message = await this.messageRepo
      .createQueryBuilder('message')
      .innerJoin('message.lead', 'lead')
      .where('message.id = :messageId', { messageId })
      .andWhere('lead.userId = :userId', { userId })
      .getOne();

    if (!message) {
      throw new NotFoundException('Message not found');
    }
    return message;
  }

  async getMessagesForLead(userId: string, leadId: string): Promise<Message[]> {
    // Verify lead belongs to user
    const lead = await this.leadsRepo.findByIdAndUserId(leadId, userId);
    if (!lead) return [];
    return this.messageRepo.find({
      where: { leadId },
      order: { generatedAt: 'DESC' },
    });
  }

  async getLatestMessageForLead(leadId: string): Promise<Message | null> {
    return this.messageRepo.findOne({
      where: { leadId },
      order: { generatedAt: 'DESC' },
    });
  }

  async saveMessage(data: Partial<Message>): Promise<Message> {
    const message = this.messageRepo.create(data);
    return this.messageRepo.save(message);
  }
}
