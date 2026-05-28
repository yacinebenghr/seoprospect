import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { LeadSourceEntity, PipelineStatusEntity } from '@/database/entities/enums';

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
}
