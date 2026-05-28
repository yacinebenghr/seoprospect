import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { Lead } from '@/database/entities/lead.entity';
import { LeadSourceEntity, PipelineStatusEntity } from '@/database/entities/enums';
import { PagedResponse } from '@seoprospect/shared';

export interface LeadFilterOptions {
  search?: string;
  status?: PipelineStatusEntity;
  niche?: string;
  country?: string;
  source?: LeadSourceEntity;
  page?: number;
  limit?: number;
}

@Injectable()
export class LeadsRepository {
  constructor(@InjectRepository(Lead) private readonly repo: Repository<Lead>) {}

  async findByIdAndUserId(id: string, userId: string): Promise<Lead | null> {
    return this.repo.findOne({ where: { id, userId } });
  }

  async findAllWithFilters(userId: string, options: LeadFilterOptions): Promise<PagedResponse<Lead>> {
    const page = options.page ?? 1;
    const limit = options.limit ?? 20;
    const skip = (page - 1) * limit;

    const qb: SelectQueryBuilder<Lead> = this.repo
      .createQueryBuilder('lead')
      .where('lead.userId = :userId', { userId });

    if (options.search) {
      qb.andWhere(
        '(lead.companyName ILIKE :search OR lead.website ILIKE :search OR lead.contactEmail ILIKE :search)',
        { search: `%${options.search}%` },
      );
    }

    if (options.status) {
      qb.andWhere('lead.pipelineStatus = :status', { status: options.status });
    }

    if (options.niche) {
      qb.andWhere('lead.niche ILIKE :niche', { niche: `%${options.niche}%` });
    }

    if (options.country) {
      qb.andWhere('lead.country ILIKE :country', { country: `%${options.country}%` });
    }

    if (options.source) {
      qb.andWhere('lead.source = :source', { source: options.source });
    }

    qb.orderBy('lead.createdAt', 'DESC').skip(skip).take(limit);

    const [data, total] = await qb.getManyAndCount();

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async deleteByIdAndUserId(id: string, userId: string): Promise<boolean> {
    const result = await this.repo.delete({ id, userId });
    return (result.affected ?? 0) > 0;
  }

  async findAllByUserIdForKanban(userId: string): Promise<Lead[]> {
    return this.repo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  create(data: Partial<Lead>): Lead {
    return this.repo.create(data);
  }

  save(lead: Lead): Promise<Lead> {
    return this.repo.save(lead);
  }

  saveMany(leads: Lead[]): Promise<Lead[]> {
    return this.repo.save(leads);
  }
}
