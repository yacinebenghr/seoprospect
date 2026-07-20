export enum AuditStatus {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
  FAILED = 'FAILED',
}

export interface AuditIssue {
  category: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  description: string;
  recommendation: string;
}

export interface QuickWin {
  title: string;
  impact: 'high' | 'medium' | 'low';
  effort: 'easy' | 'moderate' | 'hard';
  description: string;
}

export interface Audit {
  id: string;
  leadId: string;
  workflowRunId: string | null;
  seoScore: number | null;
  issues: AuditIssue[];
  quickWins: QuickWin[];
  salesAngle: string | null;
  summary: string | null;
  rawPagespeedData: Record<string, unknown> | null;
  status: AuditStatus;
  lastError: string | null;
  /** Token du rapport public partagé ; null = aucun lien de partage actif. */
  shareToken: string | null;
  generatedAt: string | null;
  createdAt: string;
}

export interface RunAuditDto {
  leadId: string;
}

export interface AuditCallbackDto {
  workflowRunId: string;
  leadId: string;
  status: 'DONE' | 'FAILED';
  seoScore?: number;
  issues?: AuditIssue[];
  quickWins?: QuickWin[];
  salesAngle?: string;
  summary?: string;
  rawPagespeedData?: Record<string, unknown>;
  error?: string;
}
