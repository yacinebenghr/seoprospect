import { IsEnum, IsOptional, IsUUID } from 'class-validator';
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
