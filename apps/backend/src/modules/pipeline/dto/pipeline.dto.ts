import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { PipelineStatusEntity } from '@/database/entities/enums';

export class UpdateStatusDto {
  @IsUUID()
  leadId!: string;

  @IsEnum(PipelineStatusEntity)
  status!: PipelineStatusEntity;

  @IsString()
  @IsOptional()
  notes?: string;
}
