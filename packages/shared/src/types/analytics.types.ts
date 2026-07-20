import { PipelineStatus } from './lead.types';

export interface DashboardMetrics {
  totalLeads: number;
  auditsGenerated: number;
  messagesSent: number;
  emailsOpened: number;
  emailsBounced: number;
  emailOpenRate: number;
  followUpsDueToday: number;
  replies: number;
  callsBooked: number;
  proposalsSent: number;
  won: number;
  lost: number;
  conversionRate: number;
}

export interface FunnelStage {
  status: PipelineStatus;
  count: number;
  percentage: number;
}

export interface PipelineFunnel {
  stages: FunnelStage[];
  total: number;
}
