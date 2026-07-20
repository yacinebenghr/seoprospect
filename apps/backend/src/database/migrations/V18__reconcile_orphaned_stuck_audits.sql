-- One-time data fix: a few Audit rows from past sessions are stuck PENDING/IN_PROGRESS
-- because their linked workflow_queue item already exhausted all retries (DEAD) before
-- the scheduler's status-sync-on-failure logic existed. Reconcile them so they don't show
-- as permanently "in progress" with no way out.
UPDATE audits
SET status = 'FAILED', last_error = 'Echec lors d''une session precedente (file d''attente expiree sans reponse).'
WHERE status IN ('PENDING', 'IN_PROGRESS');
