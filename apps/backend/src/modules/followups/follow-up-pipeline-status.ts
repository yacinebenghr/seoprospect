import { FollowUpType, PipelineStatusEntity } from '@/database/entities/enums';

/**
 * Colonne du pipeline commercial qu'un lead atteint une fois la relance
 * RÉELLEMENT partie chez le prospect.
 *
 * `FINAL` reste volontairement sur `FOLLOWUP_2` : le Kanban n'a pas de colonne
 * "relance finale", et faire avancer le lead plus loin le rapprocherait
 * visuellement de `REPLIED` sans qu'il ait répondu.
 *
 * Module pur (aucune dépendance Nest/TypeORM) : partagé entre le centre de
 * relances et le worker d'envoi sans créer de cycle entre leurs modules.
 */
export const FOLLOW_UP_PIPELINE_STATUS: Record<FollowUpType, PipelineStatusEntity> = {
  [FollowUpType.FOLLOWUP_1]: PipelineStatusEntity.FOLLOWUP_1,
  [FollowUpType.FOLLOWUP_2]: PipelineStatusEntity.FOLLOWUP_2,
  [FollowUpType.FINAL]: PipelineStatusEntity.FOLLOWUP_2,
};

/** Libellé FR de l'événement de pipeline, visible dans l'historique du lead. */
export const FOLLOW_UP_PIPELINE_NOTE: Record<FollowUpType, string> = {
  [FollowUpType.FOLLOWUP_1]: 'Relance 1 envoyée',
  [FollowUpType.FOLLOWUP_2]: 'Relance 2 envoyée',
  [FollowUpType.FINAL]: 'Relance finale envoyée',
};
