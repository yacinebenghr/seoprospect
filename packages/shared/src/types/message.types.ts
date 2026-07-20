export enum Tone {
  PROFESSIONAL = 'PROFESSIONAL',
  CASUAL = 'CASUAL',
  DIRECT = 'DIRECT',
  CONSULTATIVE = 'CONSULTATIVE',
}

export enum MessageStatus {
  PENDING = 'PENDING',
  DONE = 'DONE',
  FAILED = 'FAILED',
}

export interface Message {
  id: string;
  leadId: string;
  auditId: string | null;
  workflowRunId: string | null;
  tone: Tone;
  status: MessageStatus;
  lastError: string | null;
  subject: string | null;
  firstMessage: string | null;
  followUp1: string | null;
  followUp2: string | null;
  finalFollowUp: string | null;
  generatedAt: string;
}

export interface GenerateMessageDto {
  leadId: string;
  auditId?: string;
  tone: Tone;
}

export interface MessageCallbackDto {
  workflowRunId: string;
  leadId: string;
  messageId?: string;
  status: 'DONE' | 'FAILED';
  tone?: Tone;
  subject?: string;
  firstMessage?: string;
  followUp1?: string;
  followUp2?: string;
  finalFollowUp?: string;
  error?: string;
}
