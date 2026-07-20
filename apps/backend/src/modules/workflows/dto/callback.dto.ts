import { IsEnum, IsOptional, IsString, IsUUID, IsNumber, IsArray } from 'class-validator';

export class AuditCallbackDto {
  @IsUUID()
  leadId!: string;

  @IsString()
  workflowRunId!: string;

  @IsEnum(['DONE', 'FAILED'])
  status!: 'DONE' | 'FAILED';

  @IsNumber()
  @IsOptional()
  seoScore?: number;

  @IsArray()
  @IsOptional()
  issues?: unknown[];

  @IsArray()
  @IsOptional()
  quickWins?: unknown[];

  @IsString()
  @IsOptional()
  salesAngle?: string;

  @IsString()
  @IsOptional()
  summary?: string;

  @IsOptional()
  rawPagespeedData?: Record<string, unknown>;

  @IsString()
  @IsOptional()
  auditId?: string;

  @IsString()
  @IsOptional()
  error?: string;
}

export class MessageCallbackDto {
  @IsUUID()
  leadId!: string;

  @IsString()
  workflowRunId!: string;

  @IsUUID()
  @IsOptional()
  messageId?: string;

  @IsEnum(['DONE', 'FAILED'])
  status!: 'DONE' | 'FAILED';

  @IsString()
  @IsOptional()
  tone?: string;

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

  @IsString()
  @IsOptional()
  error?: string;
}

export class EmailSentCallbackDto {
  @IsUUID()
  leadId!: string;

  @IsString()
  @IsOptional()
  outreachEmailId?: string;

  @IsString()
  @IsOptional()
  providerMessageId?: string;

  @IsEnum(['SENT', 'FAILED'])
  status!: 'SENT' | 'FAILED';

  @IsString()
  @IsOptional()
  error?: string;
}
