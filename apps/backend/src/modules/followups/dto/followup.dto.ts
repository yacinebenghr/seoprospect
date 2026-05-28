import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { FollowUpStatus } from '@/database/entities/enums';

export class FilterFollowUpsDto {
  @IsEnum(FollowUpStatus)
  @IsOptional()
  status?: FollowUpStatus;

  @IsUUID()
  @IsOptional()
  leadId?: string;
}
