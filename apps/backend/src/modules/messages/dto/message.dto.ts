import { IsEnum, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';
import { ToneEntity } from '@/database/entities/enums';

export class GenerateMessageDto {
  @IsUUID()
  leadId!: string;

  @IsUUID()
  @IsOptional()
  auditId?: string;

  @IsEnum(ToneEntity)
  tone!: ToneEntity;
}

export class SaveTemplateDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsEnum(ToneEntity)
  @IsOptional()
  tone?: ToneEntity;

  @IsString()
  @IsOptional()
  subject?: string;

  @IsString()
  @IsOptional()
  firstMessage?: string;

  @IsString()
  @IsOptional()
  followUp1?: string;

  @IsString()
  @IsOptional()
  followUp2?: string;

  @IsString()
  @IsOptional()
  finalFollowUp?: string;
}
