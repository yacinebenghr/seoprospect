export enum PlanType {
  FREE = 'FREE',
  STARTER = 'STARTER',
  PRO = 'PRO',
  AGENCY = 'AGENCY',
}

export enum LeadSourceEntity {
  MANUAL = 'MANUAL',
  CSV_IMPORT = 'CSV_IMPORT',
  EXTENSION = 'EXTENSION',
  API = 'API',
}

export enum PipelineStatusEntity {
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

export enum AuditStatusEntity {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
  FAILED = 'FAILED',
}

export enum MessageStatusEntity {
  PENDING = 'PENDING',
  DONE = 'DONE',
  FAILED = 'FAILED',
}

export enum WorkflowType {
  AUDIT = 'AUDIT',
  MESSAGE = 'MESSAGE',
  FOLLOWUP = 'FOLLOWUP',
  SEND = 'SEND',
}

export enum QueueStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  DONE = 'DONE',
  FAILED = 'FAILED',
  DEAD = 'DEAD',
}

export enum ToneEntity {
  PROFESSIONAL = 'PROFESSIONAL',
  CASUAL = 'CASUAL',
  DIRECT = 'DIRECT',
  CONSULTATIVE = 'CONSULTATIVE',
}

export enum DeliveryStatus {
  PENDING = 'PENDING',
  SENT = 'SENT',
  BOUNCED = 'BOUNCED',
  OPENED = 'OPENED',
  REPLIED = 'REPLIED',
}

export enum FollowUpType {
  FOLLOWUP_1 = 'FOLLOWUP_1',
  FOLLOWUP_2 = 'FOLLOWUP_2',
  FINAL = 'FINAL',
}

export enum FollowUpStatus {
  SCHEDULED = 'SCHEDULED',
  SENT = 'SENT',
  SKIPPED = 'SKIPPED',
  CANCELLED = 'CANCELLED',
}

export enum TriggeredByEntity {
  USER = 'USER',
  SYSTEM = 'SYSTEM',
  WORKFLOW = 'WORKFLOW',
}
