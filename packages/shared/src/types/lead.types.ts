export enum LeadSource {
  MANUAL = 'MANUAL',
  CSV_IMPORT = 'CSV_IMPORT',
  EXTENSION = 'EXTENSION',
  API = 'API',
}

export enum PipelineStatus {
  NEW = 'NEW',
  AUDIT_READY = 'AUDIT_READY',
  MESSAGE_READY = 'MESSAGE_READY',
  SENT = 'SENT',
  FOLLOWUP_1 = 'FOLLOWUP_1',
  FOLLOWUP_2 = 'FOLLOWUP_2',
  REPLIED = 'REPLIED',
  CALL_BOOKED = 'CALL_BOOKED',
  PROPOSAL_SENT = 'PROPOSAL_SENT',
  WON = 'WON',
  LOST = 'LOST',
}

export interface Lead {
  id: string;
  userId: string;
  companyName: string;
  website: string;
  niche: string | null;
  city: string | null;
  country: string | null;
  contactName: string | null;
  contactEmail: string | null;
  linkedinUrl: string | null;
  phone: string | null;
  notes: string | null;
  source: LeadSource;
  leadScore: number;
  pipelineStatus: PipelineStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateLeadDto {
  companyName: string;
  website: string;
  niche?: string;
  city?: string;
  country?: string;
  contactName?: string;
  contactEmail?: string;
  linkedinUrl?: string;
  phone?: string;
  notes?: string;
  source?: LeadSource;
  leadScore?: number;
}

export interface UpdateLeadDto {
  companyName?: string;
  website?: string;
  niche?: string;
  city?: string;
  country?: string;
  contactName?: string;
  contactEmail?: string;
  linkedinUrl?: string;
  phone?: string;
  notes?: string;
  source?: LeadSource;
  leadScore?: number;
  pipelineStatus?: PipelineStatus;
}

export interface LeadFilter {
  search?: string;
  status?: PipelineStatus;
  niche?: string;
  country?: string;
  source?: LeadSource;
  page?: number;
  limit?: number;
}

export interface PagedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
