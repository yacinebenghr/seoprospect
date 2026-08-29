-- Le check applicatif anti-doublon de OutreachService.sendEmail (SELECT puis
-- INSERT, scopé leadId + type IS NULL) n'est pas atomique : deux requêtes
-- concurrentes pour le même lead (double-clic, deux onglets, retry réseau)
-- peuvent toutes les deux lire "aucun email envoyé" avant qu'aucune des deux
-- n'ait committé son INSERT, et donc toutes les deux passer — un deuxième
-- "email 1" partirait vers le même prospect avec 3 relances replanifiées
-- par-dessus celles déjà en cours (même famille de bug que le double
-- abonnement Stripe corrigé le 22/07, et que la déduplication de leads
-- corrigée le 21/06 — ici l'ultime filet de sécurité manquait au niveau DB).
-- Un seul email initial (type IS NULL) par lead : la contrainte partielle
-- ci-dessous est le dernier rempart, l'application continue de vérifier en
-- amont pour donner un message d'erreur explicite AVANT de tenter l'envoi.
CREATE UNIQUE INDEX idx_outreach_emails_unique_initial_send
  ON outreach_emails (lead_id)
  WHERE type IS NULL;
