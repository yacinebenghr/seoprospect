import {
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  IsNotEmpty,
  IsArray,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { LeadSourceEntity, PipelineStatusEntity } from '@/database/entities/enums';
import { ActivityType } from '@/database/entities/lead-activity-log.entity';

export class CreateActivityLogDto {
  @IsEnum(ActivityType)
  @IsOptional()
  type?: ActivityType;

  @IsString()
  @IsNotEmpty()
  content!: string;
}

export class CreateLeadDto {
  @IsString()
  companyName!: string;

  @IsUrl()
  website!: string;

  @IsString()
  @IsOptional()
  niche?: string;

  @IsString()
  @IsOptional()
  city?: string;

  @IsString()
  @IsOptional()
  country?: string;

  @IsString()
  @IsOptional()
  contactName?: string;

  @IsEmail()
  @IsOptional()
  contactEmail?: string;

  @IsUrl()
  @IsOptional()
  linkedinUrl?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsEnum(LeadSourceEntity)
  @IsOptional()
  source?: LeadSourceEntity;

  @IsInt()
  @Min(0)
  @Max(100)
  @IsOptional()
  leadScore?: number;
}

export class UpdateLeadDto {
  @IsString()
  @IsOptional()
  companyName?: string;

  @IsUrl()
  @IsOptional()
  website?: string;

  @IsString()
  @IsOptional()
  niche?: string;

  @IsString()
  @IsOptional()
  city?: string;

  @IsString()
  @IsOptional()
  country?: string;

  @IsString()
  @IsOptional()
  contactName?: string;

  @IsEmail()
  @IsOptional()
  contactEmail?: string;

  @IsUrl()
  @IsOptional()
  linkedinUrl?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsEnum(LeadSourceEntity)
  @IsOptional()
  source?: LeadSourceEntity;

  @IsInt()
  @Min(0)
  @Max(100)
  @IsOptional()
  leadScore?: number;

  @IsEnum(PipelineStatusEntity)
  @IsOptional()
  pipelineStatus?: PipelineStatusEntity;
}

export class ScanUrlsDto {
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(20)
  urls!: string[];

  @IsString()
  @IsOptional()
  niche?: string;
}

export class DiscoverPlacesDto {
  @IsString()
  @IsNotEmpty()
  query!: string;

  @IsString()
  @IsOptional()
  location?: string;

  @IsInt()
  @Min(1)
  @Max(20)
  @IsOptional()
  @Type(() => Number)
  limit?: number;
}

export class LeadFilterDto {
  @IsString()
  @IsOptional()
  search?: string;

  @IsEnum(PipelineStatusEntity)
  @IsOptional()
  status?: PipelineStatusEntity;

  @IsString()
  @IsOptional()
  niche?: string;

  @IsString()
  @IsOptional()
  country?: string;

  @IsEnum(LeadSourceEntity)
  @IsOptional()
  source?: LeadSourceEntity;

  @IsString()
  @IsOptional()
  tag?: string;

  /** Leads "bloqués" : inactifs (updatedAt) depuis N jours, statuts actifs uniquement (hors WON/LOST) */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  @IsOptional()
  staleDays?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;

  /** Column to sort by */
  @IsString()
  @IsIn(['createdAt', 'leadScore', 'companyName', 'updatedAt'])
  @IsOptional()
  sortBy?: 'createdAt' | 'leadScore' | 'companyName' | 'updatedAt';

  /** Sort direction */
  @IsString()
  @IsIn(['ASC', 'DESC'])
  @IsOptional()
  sortOrder?: 'ASC' | 'DESC';
}
