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
  /**
   * true si le nombre total de leads de l'utilisateur dépasse la limite
   * chargée par le Kanban (voir PipelineService.getKanban — un board sans
   * borne devenait de plus en plus lourd/lent à mesure que les leads WON/LOST
   * s'accumulaient sur la durée de vie d'un compte). Optionnel pour rester
   * compatible avec d'anciens clients/tests qui ne le liraient pas.
   */
  truncated?: boolean;
  /** Nombre total réel de leads de l'utilisateur (peut dépasser le nombre affiché). */
  totalLeadsCount?: number;
}
