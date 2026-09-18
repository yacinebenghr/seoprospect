export enum LeadSource {
  MANUAL = 'MANUAL',
  CSV_IMPORT = 'CSV_IMPORT',
  EXTENSION = 'EXTENSION',
  API = 'API',
  /** Prospect ajouté depuis la page Découverte (recherche, scan, Places) — voir V29. */
  DISCOVERY = 'DISCOVERY',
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

export interface LeadTag {
  id: string;
  name: string;
  color: string;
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
  tags?: LeadTag[];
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
  tag?: string;
  staleDays?: number;
  page?: number;
  limit?: number;
  sortBy?: 'createdAt' | 'leadScore' | 'companyName' | 'updatedAt';
  sortOrder?: 'ASC' | 'DESC';
}

export interface PagedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
