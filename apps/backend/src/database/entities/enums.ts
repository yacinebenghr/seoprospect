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
  /** Prospect ajouté depuis la page Découverte (recherche, scan, Places) — voir V29. */
  DISCOVERY = 'DISCOVERY',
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

/**
 * SEND a été retiré le 16/09/2026 (migration V28). Il n'a jamais été enqueué
 * par aucun code : `WorkflowsService.enqueue` n'est appelé qu'avec AUDIT,
 * MESSAGE ou FOLLOWUP. Le workflow n8n correspondant envoyait un email
 * directement via SendGrid, hors de `OutreachService.sendEmail` — donc sans
 * réservation de quota, sans vérification MX, sans SMTP personnalisé de
 * l'utilisateur et sans la garde anti-doublon `alreadySent`. Même raisonnement
 * que le retrait de FOLLOWUP le 11/09 : un envoi d'email ne doit pas avoir
 * deux implémentations dont une sans filet.
 */
export enum WorkflowType {
  AUDIT = 'AUDIT',
  MESSAGE = 'MESSAGE',
  FOLLOWUP = 'FOLLOWUP',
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
  // Ligne "réservée" pendant l'envoi SMTP/SendGrid lui-même (voir
  // OutreachService.sendEmail, migration V27) — jamais vue par l'utilisateur
  // plus de quelques secondes en pratique, sauf crash serveur en plein envoi.
  PENDING = 'PENDING',
  SENT = 'SENT',
  BOUNCED = 'BOUNCED',
  OPENED = 'OPENED',
  REPLIED = 'REPLIED',
  // Réservation créée puis envoi SMTP/SendGrid effectivement échoué — l'email
  // n'est JAMAIS parti chez le prospect (contrairement à BOUNCED, qui suppose
  // une remise puis un rejet). Ne compte ni pour le quota du jour ni pour le
  // dédoublonnage "déjà envoyé" — l'utilisateur peut réessayer normalement.
  FAILED = 'FAILED',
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
