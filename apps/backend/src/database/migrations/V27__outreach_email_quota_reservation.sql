-- Suite directe du point laissé volontairement en suspens le 31/07 :
-- AuditsService.runAudit et MessagesService.generateMessage sérialisent déjà
-- leur comptage de quota + création de ligne PENDING par utilisateur via un
-- verrou advisory Postgres (pg_advisory_xact_lock) — mais OutreachService
-- .sendEmail ne pouvait pas réutiliser tel quel ce pattern : l'envoi SMTP/
-- SendGrid y est synchrone dans la requête (jusqu'à 30s de timeout), et tenir
-- un verrou (ou une transaction) pendant un appel réseau externe aussi long
-- aurait bloqué un slot de la pool de connexions DB pendant toute la durée
-- de l'envoi — risque de saturation sous charge.
--
-- Solution retenue (implémentée dans outreach.service.ts) : découpler la
-- RÉSERVATION du quota de l'ENVOI lui-même.
--   1. Sous verrou advisory (rapide, jamais tenu pendant l'appel réseau) :
--      compter le quota du jour ET insérer immédiatement une ligne
--      OutreachEmail en delivery_status = 'PENDING' (sent_at NULL) — cette
--      ligne "réserve" le slot de quota pour tout autre appel concurrent.
--   2. Hors verrou, hors transaction : l'appel SMTP/SendGrid lent a lieu.
--   3. La ligne réservée est mise à jour : SENT (+ sent_at) si l'envoi a
--      réussi, FAILED s'il a échoué (l'email n'est jamais parti — ne doit
--      bloquer ni un futur quota, ni un nouvel essai sur ce même lead).
--
-- Cette migration :
--   (a) ajoute la valeur FAILED à l'enum delivery_status (voir enums.ts) ;
--   (b) recrée idx_outreach_emails_unique_initial_send (V22) en excluant
--       delivery_status = 'FAILED' — sans ça, un premier essai échoué
--       bloquerait DÉFINITIVEMENT tout renvoi vers ce lead (l'index unique
--       partiel actuel ne distingue pas "email vraiment envoyé" de
--       "réservation avortée").
--
-- Note Postgres : ALTER TYPE ... ADD VALUE ne peut pas être utilisé dans la
-- même transaction qui l'exécute avant PG12 — psql exécute chaque instruction
-- top-level de ce fichier dans sa propre transaction implicite (pas de
-- BEGIN/COMMIT explicite ici), donc aucun souci d'ordonnancement.
ALTER TYPE delivery_status ADD VALUE IF NOT EXISTS 'FAILED';

DROP INDEX IF EXISTS idx_outreach_emails_unique_initial_send;

CREATE UNIQUE INDEX idx_outreach_emails_unique_initial_send
  ON outreach_emails (lead_id)
  WHERE type IS NULL AND delivery_status <> 'FAILED';
