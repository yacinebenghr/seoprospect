import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import { Lead } from '@/database/entities/lead.entity';
import { LeadSourceEntity } from '@/database/entities/enums';
import { LeadsRepository, LeadFilterOptions } from './leads.repository';
import { CreateLeadDto, UpdateLeadDto, LeadFilterDto } from './dto/lead.dto';
import { PagedResponse } from '@seoprospect/shared';

export interface CsvImportResult {
  imported: number;
  skipped: number;
  errors: string[];
}

@Injectable()
export class LeadsService {
  constructor(private readonly leadsRepo: LeadsRepository) {}

  async createLead(userId: string, dto: CreateLeadDto): Promise<Lead> {
    const lead = this.leadsRepo.create({
      ...dto,
      userId,
      source: dto.source ?? LeadSourceEntity.MANUAL,
      leadScore: dto.leadScore ?? 0,
    });
    return this.leadsRepo.save(lead);
  }

  async getLeadById(userId: string, id: string): Promise<Lead> {
    const lead = await this.leadsRepo.findByIdAndUserId(id, userId);
    if (!lead) {
      throw new NotFoundException('Lead not found');
    }
    return lead;
  }

  async getLeads(userId: string, filter: LeadFilterDto): Promise<PagedResponse<Lead>> {
    const options: LeadFilterOptions = {
      search: filter.search,
      status: filter.status,
      niche: filter.niche,
      country: filter.country,
      source: filter.source,
      page: filter.page,
      limit: filter.limit,
    };
    return this.leadsRepo.findAllWithFilters(userId, options);
  }

  async updateLead(userId: string, id: string, dto: UpdateLeadDto): Promise<Lead> {
    const lead = await this.getLeadById(userId, id);
    Object.assign(lead, dto);
    return this.leadsRepo.save(lead);
  }

  async deleteLead(userId: string, id: string): Promise<void> {
    const deleted = await this.leadsRepo.deleteByIdAndUserId(id, userId);
    if (!deleted) {
      throw new NotFoundException('Lead not found');
    }
  }

  async importFromCsv(userId: string, buffer: Buffer): Promise<CsvImportResult> {
    const result: CsvImportResult = { imported: 0, skipped: 0, errors: [] };

    let rows: Record<string, string>[];
    try {
      rows = parse(buffer, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      }) as Record<string, string>[];
    } catch {
      throw new BadRequestException('Invalid CSV format');
    }

    const leads: Lead[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const companyName = row['company_name'] ?? row['companyName'] ?? row['Company'];
      const website = row['website'] ?? row['Website'];

      if (!companyName || !website) {
        result.skipped++;
        result.errors.push(`Row ${i + 2}: missing company_name or website`);
        continue;
      }

      const lead = this.leadsRepo.create({
        userId,
        companyName,
        website,
        niche: row['niche'] ?? row['Niche'] ?? null,
        city: row['city'] ?? row['City'] ?? null,
        country: row['country'] ?? row['Country'] ?? null,
        contactName: row['contact_name'] ?? row['contactName'] ?? null,
        contactEmail: row['contact_email'] ?? row['contactEmail'] ?? null,
        phone: row['phone'] ?? row['Phone'] ?? null,
        notes: row['notes'] ?? row['Notes'] ?? null,
        source: LeadSourceEntity.CSV_IMPORT,
        leadScore: 0,
      });

      leads.push(lead);
    }

    if (leads.length > 0) {
      try {
        await this.leadsRepo.saveMany(leads);
        result.imported = leads.length;
      } catch {
        throw new BadRequestException('Failed to import leads');
      }
    }

    return result;
  }
}
