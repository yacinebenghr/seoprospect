export enum Tone {
  PROFESSIONAL = 'PROFESSIONAL',
  CASUAL = 'CASUAL',
  DIRECT = 'DIRECT',
  CONSULTATIVE = 'CONSULTATIVE',
}

export interface Message {
  id: string;
  leadId: string;
  auditId: string | null;
  workflowRunId: string | null;
  tone: Tone;
  subject: string;
  firstMessage: string;
  followUp1: string;
  followUp2: string;
  finalFollowUp: string;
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
  status: 'DONE' | 'FAILED';
  tone?: Tone;
  subject?: string;
  firstMessage?: string;
  followUp1?: string;
  followUp2?: string;
  finalFollowUp?: string;
  error?: string;
}
