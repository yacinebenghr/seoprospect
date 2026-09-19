-- V30: désinscription des prospects (conformité + délivrabilité)
--
-- ⚑ Priorité fixée par Yacine le 18/09, bloqueur n°1 avant toute facturation.
-- Jusqu'ici le produit n'avait AUCUN mécanisme de désinscription (0 occurrence
-- dans tout le code). Pour un outil de prospection à froid c'est double peine :
--   - réglementaire : RGPD art. 21 (droit d'opposition) et LCEN/CAN-SPAM
--     exigent un moyen simple et gratuit de ne plus être sollicité ;
--   - délivrabilité : sans lien de désinscription ni en-tête `List-Unsubscribe`,
--     le destinataire n'a que le bouton « Spam » pour se défendre. Gmail et
--     Yahoo imposent depuis 2024 la désinscription en un clic aux expéditeurs
--     de volume, et un taux de plainte > 0,3 % fait basculer le domaine en
--     spam. C'est le domaine du CLIENT qui brûle, pas le nôtre — donc son
--     activité, donc son abonnement.
--
-- ── Périmètre de la désinscription : (expéditeur, destinataire) ──────────────
-- Volontairement PAS globale au produit. Deux agences clientes peuvent
-- légitimement prospecter la même entreprise ; un prospect qui se désinscrit
-- de l'agence A n'a rien demandé à l'agence B, et suspendre les envois de B
-- serait une décision que personne n'a prise. La clé d'unicité est donc
-- (user_id, LOWER(email)) : la désinscription vaut pour la relation
-- commerciale, ce qui est exactement le périmètre du consentement.
--
-- ── Pourquoi une ligne par destinataire, créée AVANT toute désinscription ────
-- Cette table n'est pas une liste de désinscrits, c'est le registre des
-- destinataires d'un expéditeur ; `unsubscribed_at IS NOT NULL` est l'état
-- « désinscrit ». Ce choix vient d'une contrainte concrète : le lien placé en
-- pied d'email doit être STABLE — le même dans l'email initial et dans les
-- relances J+3/J+7/J+14, qui partent des jours plus tard depuis un worker.
-- Un token tiré au moment de l'envoi donnerait quatre liens différents pour un
-- même prospect, et un clic sur le lien de l'email initial ne dirait rien des
-- relances déjà planifiées. La ligne est donc créée à la volée au premier
-- envoi (voir UnsubscribeService.issueToken) et son token resservira ensuite.
--
-- Alternative écartée : un token HMAC dérivé de (user_id, email) avec
-- JWT_SECRET, sans table. Séduisant (aucune écriture à l'envoi) mais toute
-- rotation de JWT_SECRET invaliderait d'un coup les liens de désinscription
-- de tous les emails DÉJÀ partis — des liens qu'on ne peut plus corriger,
-- dans des boîtes mail qu'on ne contrôle pas. Un lien de désinscription mort
-- est précisément la faute qu'on corrige ici.
--
-- Le token est un hex de 32 octets (64 caractères) : il est la seule
-- authentification de la page publique, qui agit sans session ni mot de passe.

CREATE TABLE IF NOT EXISTS outreach_recipients (
  id                  UUID         NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id             UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email               VARCHAR(320) NOT NULL,
  unsubscribe_token   VARCHAR(64)  NOT NULL,
  unsubscribed_at     TIMESTAMPTZ  NULL,
  unsubscribe_reason  TEXT         NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Un seul registre par couple (expéditeur, destinataire). LOWER(email) parce
-- que la casse n'est pas significative dans la partie domaine et que les
-- fournisseurs grand public l'ignorent aussi côté boîte : sans ça,
-- « Contact@Exemple.fr » recevrait encore les relances après désinscription de
-- « contact@exemple.fr ». Même parti pris que idx_users_unique_email_ci (V25).
-- C'est aussi l'index qui sert la garde d'envoi, sur son chemin exact.
CREATE UNIQUE INDEX IF NOT EXISTS idx_outreach_recipients_unique_user_email
  ON outreach_recipients (user_id, LOWER(email));

-- Le token est la clé d'entrée de la page publique : unique, et indexé parce
-- que c'est le seul critère de recherche de cette page.
CREATE UNIQUE INDEX IF NOT EXISTS idx_outreach_recipients_token
  ON outreach_recipients (unsubscribe_token);
