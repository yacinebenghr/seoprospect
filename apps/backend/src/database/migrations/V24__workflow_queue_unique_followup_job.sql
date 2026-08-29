-- Même famille de bug que V22 (outreach_emails) : FollowupsService.processFollowUp
-- (appelé par le cron ET par le clic "Envoyer" manuel) vérifie hasLiveQueueJob()
-- (SELECT COUNT sur workflow_queue) AVANT de créer le job d'envoi — un SELECT
-- puis un INSERT, pas une opération atomique. Deux appels concurrents pour la
-- MÊME relance (le bug frontend corrigé le même jour permettait de cliquer
-- "Envoyer" sur une relance alors qu'un envoi précédent était encore en vol —
-- voir followups/page.tsx, sendingId/reschedulingId partagés entre lignes)
-- pouvaient tous les deux lire "aucun job en file" avant qu'aucun des deux
-- n'ait committé son INSERT, créant deux jobs WorkflowQueue de type FOLLOWUP
-- pour la même relance — donc un email de relance envoyé deux fois au même
-- prospect. Cette contrainte partielle est le dernier rempart (l'application
-- continue de vérifier hasLiveQueueJob() en amont pour un message FR explicite
-- avant de tenter l'enqueue) : un seul job FOLLOWUP "vivant" (PENDING/PROCESSING)
-- par followUpId. Le payload est un JSONB générique partagé par tous les types
-- de workflow (AUDIT/MESSAGE/FOLLOWUP/SEND) — la clause `workflow_type = 'FOLLOWUP'`
-- scope l'index pour ne pas contraindre les payloads des autres types, qui
-- n'ont pas de champ `followUpId`.
CREATE UNIQUE INDEX idx_workflow_queue_unique_live_followup
  ON workflow_queue ((payload ->> 'followUpId'))
  WHERE workflow_type = 'FOLLOWUP' AND status IN ('PENDING', 'PROCESSING');
