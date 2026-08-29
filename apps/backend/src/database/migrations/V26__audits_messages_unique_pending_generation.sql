-- Même famille de bug que V22 (outreach_emails) et V24 (workflow_queue) :
-- AuditsService.runAudit et MessagesService.generateMessage vérifient déjà
-- qu'aucun audit/message PENDING (et, pour les audits, IN_PROGRESS) n'existe
-- pour ce lead avant d'en créer un — mais c'est un SELECT suivi d'un INSERT,
-- pas une opération atomique. Deux requêtes concurrentes pour le même lead
-- (double-clic sur "Lancer l'audit"/"Générer les messages", ou une requête
-- retentée après un timeout réseau côté client) peuvent toutes les deux lire
-- "rien en cours" avant qu'aucune des deux n'ait committé son INSERT — deux
-- lignes PENDING (et deux jobs WorkflowQueue) sont alors créées pour le même
-- lead, chacune déclenchant un vrai appel PageSpeed + Claude payant, sans
-- qu'aucune erreur ne soit jamais montrée à l'utilisateur (le check applicatif
-- n'a bloqué ni l'une ni l'autre requête) — pure duplication de coût API sans
-- aucun bénéfice, et un doublon totalement invisible du point de vue produit.
-- Ces contraintes partielles sont le dernier rempart — l'application continue
-- de vérifier en amont (SELECT) pour donner un message FR explicite avant de
-- tenter l'insertion ; le try/catch sur le save() traduit une violation 23505
-- en ce même message plutôt que le générique du filtre d'exceptions global.
CREATE UNIQUE INDEX idx_audits_unique_active_per_lead
  ON audits (lead_id)
  WHERE status IN ('PENDING', 'IN_PROGRESS');

CREATE UNIQUE INDEX idx_messages_unique_pending_per_lead
  ON messages (lead_id)
  WHERE status = 'PENDING';
