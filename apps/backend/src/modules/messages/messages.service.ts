import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Message } from '@/database/entities/message.entity';
import { MessageTemplate } from '@/database/entities/message-template.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { User } from '@/database/entities/user.entity';
import { MessageStatusEntity, QueueStatus, WorkflowType } from '@/database/entities/enums';
import { LeadsRepository } from '@/modules/leads/leads.repository';
import { GenerateMessageDto, SaveTemplateDto } from './dto/message.dto';

@Injectable()
export class MessagesService {
  constructor(
    @InjectRepository(Message) private readonly messageRepo: Repository<Message>,
    @InjectRepository(MessageTemplate) private readonly templateRepo: Repository<MessageTemplate>,
    @InjectRepository(WorkflowQueue) private readonly queueRepo: Repository<WorkflowQueue>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly leadsRepo: LeadsRepository,
  ) {}

  async generateMessage(
    userId: string,
    dto: GenerateMessageDto,
  ): Promise<{ queued: boolean; messageId: string }> {
    const lead = await this.leadsRepo.findByIdAndUserId(dto.leadId, userId);
    if (!lead) {
      throw new NotFoundException('Lead introuvable.');
    }

    // Anti-double-enqueue (même garde que runAudit) : une génération est déjà
    // en cours pour ce lead — un second clic créerait un doublon PENDING et
    // un second job de génération (double coût API Claude).
    const alreadyPending = await this.messageRepo.findOne({
      where: { leadId: dto.leadId, status: MessageStatusEntity.PENDING },
    });
    if (alreadyPending) {
      throw new BadRequestException(
        'Une génération de messages est déjà en cours pour ce lead — elle sera prête dans quelques secondes.',
      );
    }

    // Quota journalier de générations : chaque génération est un appel à
    // l'API Claude (coûteux). Plafond = emailQuotaDaily du plan — on ne peut
    // pas utilement générer plus de séquences par jour qu'on ne peut envoyer
    // d'emails (il n'existe pas de messageQuotaDaily dédié en base).
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (user) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);

      const generationsToday = await this.messageRepo
        .createQueryBuilder('m')
        .innerJoin('m.lead', 'l')
        .where('l.userId = :userId', { userId })
        .andWhere('m.generatedAt >= :today', { today })
        .andWhere('m.generatedAt < :tomorrow', { tomorrow })
        .getCount();

      if (generationsToday >= user.emailQuotaDaily) {
        throw new BadRequestException(
          `Quota journalier de générations de messages atteint (${user.emailQuotaDaily}/jour). Passez à un plan supérieur pour générer davantage de séquences.`,
        );
      }
    }

    // Pre-create a PENDING row so the frontend has something to poll/observe
    // from the start, and so a failure has somewhere to record itself instead
    // of silently leaving no trace (mirrors how runAudit pre-creates the Audit row).
    const message = this.messageRepo.create({
      leadId: dto.leadId,
      auditId: dto.auditId ?? null,
      tone: dto.tone,
      status: MessageStatusEntity.PENDING,
    });
    await this.messageRepo.save(message);

    const queueItem = this.queueRepo.create({
      workflowType: WorkflowType.MESSAGE,
      leadId: dto.leadId,
      payload: {
        messageId: message.id,
        leadId: dto.leadId,
        auditId: dto.auditId ?? null,
        tone: dto.tone,
      },
      status: QueueStatus.PENDING,
    });
    await this.queueRepo.save(queueItem);

    return { queued: true, messageId: message.id };
  }

  async getMessageById(userId: string, messageId: string): Promise<Message> {
    const message = await this.messageRepo
      .createQueryBuilder('message')
      .innerJoin('message.lead', 'lead')
      .where('message.id = :messageId', { messageId })
      .andWhere('lead.userId = :userId', { userId })
      .getOne();

    if (!message) {
      throw new NotFoundException('Message introuvable.');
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

  async updateMessage(
    userId: string,
    messageId: string,
    patch: { subject?: string; firstMessage?: string; followUp1?: string; followUp2?: string; finalFollowUp?: string },
  ): Promise<Message> {
    const message = await this.messageRepo
      .createQueryBuilder('m')
      .innerJoin('m.lead', 'l')
      .where('m.id = :messageId', { messageId })
      .andWhere('l.userId = :userId', { userId })
      .getOne();

    if (!message) throw new NotFoundException('Message introuvable.');

    // Un message encore en génération va être écrasé par le worker dans
    // quelques secondes — accepter l'édition perdrait silencieusement le
    // travail de l'utilisateur.
    if (message.status === MessageStatusEntity.PENDING) {
      throw new BadRequestException(
        'La génération de ce message est en cours — attendez quelques secondes avant de le modifier.',
      );
    }

    // Un objet vide ferait échouer l'envoi plus tard avec un message confus :
    // on bloque immédiatement avec la vraie cause.
    if (patch.subject !== undefined && patch.subject.trim().length === 0) {
      throw new BadRequestException("L'objet de l'email ne peut pas être vide.");
    }

    Object.assign(message, patch);
    return this.messageRepo.save(message);
  }

  async saveMessage(data: Partial<Message>): Promise<Message> {
    const message = this.messageRepo.create(data);
    return this.messageRepo.save(message);
  }

  async saveTemplate(userId: string, dto: SaveTemplateDto): Promise<MessageTemplate> {
    const template = this.templateRepo.create({
      userId,
      name: dto.name,
      tone: dto.tone ?? null,
      subject: dto.subject ?? null,
      firstMessage: dto.firstMessage ?? null,
      followUp1: dto.followUp1 ?? null,
      followUp2: dto.followUp2 ?? null,
      finalFollowUp: dto.finalFollowUp ?? null,
    });
    return this.templateRepo.save(template);
  }

  async getTemplates(userId: string): Promise<MessageTemplate[]> {
    return this.templateRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  async deleteTemplate(userId: string, templateId: string): Promise<void> {
    const result = await this.templateRepo.delete({ id: templateId, userId });
    if (!result.affected) {
      throw new NotFoundException('Template introuvable');
    }
  }
}
