-- Retrait de la valeur 'SEND' de l'enum workflow_type (V04).
--
-- SEND n'a JAMAIS été enqueué : `WorkflowsService.enqueue` n'est appelé qu'avec
-- AUDIT (audits.service.ts), MESSAGE (messages.service.ts) et FOLLOWUP
-- (followups.service.ts). La valeur existait uniquement dans l'enum, dans le
-- mapping de webhooks de n8n.client.ts et dans N8N_DELEGABLE_TYPES — un type
-- mort que `WorkflowsScheduler.processItem` aurait traité en loggant « No
-- direct processor » puis en le marquant DONE sans rien faire.
--
-- Le workflow n8n correspondant (n8n/workflows/send-agent.json) envoyait un
-- email directement via l'API SendGrid, en court-circuitant
-- `OutreachService.sendEmail` et donc : la réservation de quota sous verrou
-- (V27), la vérification MX, le SMTP personnalisé de l'utilisateur (V19), la
-- garde anti-doublon `alreadySent` / idx_outreach_emails_unique_initial_send
-- (V22) et l'avancement du pipeline après envoi réussi. Exactement le motif
-- qui a fait retirer FOLLOWUP de la délégation n8n le 11/09 : un envoi d'email
-- ne doit pas avoir deux implémentations dont une sans filet.
--
-- Postgres ne sait pas retirer une valeur d'un enum (pas de DROP VALUE) : il
-- faut recréer le type et re-typer la colonne. Le garde-fou ci-dessous refuse
-- de le faire si une ligne utilise encore SEND — ce qui ne devrait jamais
-- arriver, mais mieux vaut échouer bruyamment que perdre une ligne de file.

DO $$
DECLARE
  stray_rows BIGINT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'workflow_type' AND e.enumlabel = 'SEND'
  ) THEN
    RAISE NOTICE 'workflow_type ne contient pas SEND — rien à faire.';
    RETURN;
  END IF;

  SELECT COUNT(*) INTO stray_rows
  FROM workflow_queue
  WHERE workflow_type::text = 'SEND';

  IF stray_rows > 0 THEN
    RAISE EXCEPTION
      'V28 abandonnée : % ligne(s) de workflow_queue en workflow_type = SEND. '
      'Ce type n''est plus traité par le backend ; inspectez puis supprimez ou '
      'requalifiez ces lignes avant de relancer la migration.', stray_rows;
  END IF;

  -- idx_workflow_queue_unique_live_followup (V24) est le seul objet dont la
  -- définition référence workflow_type : son prédicat contient la constante
  -- 'FOLLOWUP', stockée sous forme d'un noeud typé avec l'OID de l'ancien enum.
  -- On le supprime et on le recrée à l'identique de part et d'autre du
  -- changement de type, plutôt que de compter sur la reconstruction implicite
  -- d'ALTER COLUMN — le tout dans la transaction du bloc DO, donc la garde
  -- anti-doublon de relance n'est jamais absente pour une autre session.
  DROP INDEX IF EXISTS idx_workflow_queue_unique_live_followup;

  ALTER TYPE workflow_type RENAME TO workflow_type_pre_v28;

  CREATE TYPE workflow_type AS ENUM ('AUDIT', 'MESSAGE', 'FOLLOWUP');

  ALTER TABLE workflow_queue
    ALTER COLUMN workflow_type TYPE workflow_type
    USING workflow_type::text::workflow_type;

  DROP TYPE workflow_type_pre_v28;

  CREATE UNIQUE INDEX idx_workflow_queue_unique_live_followup
    ON workflow_queue ((payload ->> 'followUpId'))
    WHERE workflow_type = 'FOLLOWUP' AND status IN ('PENDING', 'PROCESSING');
END
$$;
