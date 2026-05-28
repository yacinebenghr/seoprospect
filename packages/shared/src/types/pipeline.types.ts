import { Lead, PipelineStatus } from './lead.types';

export enum TriggeredBy {
  USER = 'USER',
  SYSTEM = 'SYSTEM',
  WORKFLOW = 'WORKFLOW',
}

export interface PipelineEvent {
  id: string;
  leadId: string;
  fromStatus: PipelineStatus | null;
  toStatus: PipelineStatus;
  triggeredBy: TriggeredBy;
  notes: string | null;
  createdAt: string;
}

export interface UpdateStatusDto {
  leadId: string;
  status: PipelineStatus;
  notes?: string;
}

export interface KanbanColumn {
  status: PipelineStatus;
  leads: Lead[];
}

export interface KanbanBoard {
  columns: KanbanColumn[];
}
