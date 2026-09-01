import { IsUUID } from 'class-validator';

export class RunAuditDto {
  @IsUUID()
  leadId!: string;
}
