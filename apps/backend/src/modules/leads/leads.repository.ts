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
  tag?: string;
  staleDays?: number;
  page?: number;
  limit?: number;
  sortBy?: 'createdAt' | 'leadScore' | 'companyName' | 'updatedAt';
  sortOrder?: 'ASC' | 'DESC';
}

@Injectable()
export class LeadsRepository {
  constructor(@InjectRepository(Lead) private readonly repo: Repository<Lead>) {}

  async findByIdAndUserId(id: string, userId: string): Promise<Lead | null> {
    return this.repo.findOne({ where: { id, userId } });
  }

  async findByIdsAndUserId(ids: string[], userId: string): Promise<Lead[]> {
    return this.repo
      .createQueryBuilder('lead')
      .where('lead.userId = :userId', { userId })
      .andWhere('lead.id IN (:...ids)', { ids })
      .select(['lead.id'])
      .getMany();
  }

  /** Applique tous les filtres WHERE communs (recherche, statut, niche, tag, staleDays…). */
  private applyFilters(qb: SelectQueryBuilder<Lead>, userId: string, options: LeadFilterOptions): void {
    qb.where('lead.userId = :userId', { userId });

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

    if (options.tag) {
      qb.andWhere(
        `EXISTS (
          SELECT 1 FROM lead_tags lt
          WHERE lt.lead_id = lead.id
          AND lt.user_id = :userId
          AND LOWER(lt.name) = LOWER(:tag)
        )`,
        { tag: options.tag },
      );
    }

    if (options.staleDays) {
      // Leads "bloqués" : aucune activité depuis N jours, encore dans le pipeline actif
      qb.andWhere(`lead.updatedAt < NOW() - (:staleDays || ' days')::interval`, {
        staleDays: options.staleDays,
      });
      qb.andWhere('lead.pipelineStatus NOT IN (:...closedStatuses)', {
        closedStatuses: [PipelineStatusEntity.WON, PipelineStatusEntity.LOST],
      });
    }
  }

  async findAllWithFilters(userId: string, options: LeadFilterOptions): Promise<PagedResponse<Lead>> {
    const page = options.page ?? 1;
    const limit = options.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortColumn = `lead.${options.sortBy ?? 'createdAt'}`;
    const sortDir = options.sortOrder ?? 'DESC';

    // Étape 1 : pagination des IDs SANS la jointure `tags` (relation OneToMany).
    // Combiner `leftJoinAndSelect` sur une relation "to-many" avec `.skip()/.take()`
    // applique LIMIT/OFFSET sur le SQL aplati (une ligne par paire lead×tag), pas
    // sur les entités distinctes : un lead avec plusieurs tags consomme plusieurs
    // "places" de la page, ce qui tronque silencieusement le nombre de leads
    // réellement retournés en dessous de `limit` alors que `total`/`totalPages`
    // (calculés séparément) restent corrects — des leads "disparaissent" d'une
    // page sans qu'aucune erreur ne soit levée, y compris dans l'export CSV
    // complet (même méthode, `limit: 10_000`). On pagine donc d'abord sur les
    // IDs seuls (pas de risque de duplication de lignes), puis on recharge les
    // entités complètes + tags pour exactement cet ensemble d'IDs.
    const idQb: SelectQueryBuilder<Lead> = this.repo.createQueryBuilder('lead').select('lead.id');
    this.applyFilters(idQb, userId, options);
    idQb.orderBy(sortColumn, sortDir).skip(skip).take(limit);

    const [idRows, total] = await idQb.getManyAndCount();
    const ids = idRows.map((l) => l.id);

    if (ids.length === 0) {
      return { data: [], total, page, limit, totalPages: Math.ceil(total / limit) };
    }

    // Étape 2 : entités complètes + tags pour cette page exacte, même tri (l'IN
    // ne préserve pas l'ordre de la clause WHERE — on retrie explicitement).
    const dataQb = this.repo
      .createQueryBuilder('lead')
      .leftJoinAndSelect('lead.tags', 'tag', 'tag.userId = :userId', { userId })
      .where('lead.id IN (:...ids)', { ids })
      .orderBy(sortColumn, sortDir);

    const data = await dataQb.getMany();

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

  create(data: Partial<Lead>): Lead {
    return this.repo.create(data);
  }

  save(lead: Lead): Promise<Lead> {
    return this.repo.save(lead);
  }

  saveMany(leads: Lead[]): Promise<Lead[]> {
    return this.repo.save(leads);
  }

  async findWebsitesByUserId(userId: string): Promise<string[]> {
    const leads = await this.repo
      .createQueryBuilder('l')
      .select('l.website')
      .where('l.userId = :userId', { userId })
      .getMany();
    return leads.map((l) => l.website);
  }

  async findAllForUser(userId: string): Promise<Lead[]> {
    return this.repo.find({ where: { userId }, order: { createdAt: 'DESC' } });
  }

  /**
   * Normalized domain match (strips protocol, www, trailing slash) so
   * "https://Example.com/" and "example.com" are recognized as the same lead.
   * Uses a DB-level expression to avoid loading all leads into memory.
   */
  async findByNormalizedDomain(userId: string, domain: string): Promise<Lead | null> {
    // Normalize at DB level: strip protocol, www prefix, and trailing slashes
    // so we never load all user leads into memory for a JS-side filter.
    return this.repo
      .createQueryBuilder('lead')
      .where('lead.userId = :userId', { userId })
      .andWhere(
        `LOWER(
          REGEXP_REPLACE(
            REGEXP_REPLACE(
              REGEXP_REPLACE(LOWER(lead.website), '^https?://', ''),
            '^www\\.', ''),
          '/+$', '')
        ) = :domain`,
        { domain: domain.toLowerCase() },
      )
      .getOne();
  }
}

export function normalizeDomain(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');
}
