-- L'index partiel de V13 (GAP-15) ne retirait que le protocole
-- (`^https?://`) avant de comparer les sites web, alors que la normalisation
-- applicative (`normaliseWebsite()` dans leads.service.ts, `normalizeDomain()`
-- et `findByNormalizedDomain()` dans leads.repository.ts) retire AUSSI le
-- préfixe `www.` et les slashs finaux. Résultat : la contrainte DB, censée
-- être le dernier rempart contre les doublons (l'objectif même de V13),
-- n'empêchait pas deux INSERT concurrents (double-clic, deux onglets, retry
-- réseau) d'insérer "example.com" et "www.example.com" comme deux leads
-- distincts pour le même utilisateur — alors que l'application les traite
-- partout ailleurs comme un seul et même site.
--
-- On recrée l'index avec exactement la même expression de normalisation que
-- `findByNormalizedDomain()`, pour que le dernier rempart corresponde enfin
-- à la règle appliquée partout ailleurs.
--
-- ATTENTION avant d'appliquer en production : si un doublon www/non-www existe
-- déjà pour un même utilisateur (créé via une course concurrentielle passée,
-- avant ce correctif), ce CREATE UNIQUE INDEX échouera (erreur 23505 à la
-- création de l'index) plutôt que de supprimer silencieusement des données —
-- volontairement, une suppression automatique choisirait arbitrairement quel
-- lead garder et supprimerait en cascade (ON DELETE CASCADE) tout son
-- historique d'audits/messages/emails, une perte de données trop risquée pour
-- une migration automatisée. Vérifier avant application avec :
--   SELECT user_id, LOWER(REGEXP_REPLACE(REGEXP_REPLACE(REGEXP_REPLACE(LOWER(website),
--     '^https?://', ''), '^www\.', ''), '/+$', '')) AS norm, COUNT(*)
--   FROM leads GROUP BY user_id, norm HAVING COUNT(*) > 1;
-- Si cette requête retourne des lignes, résoudre les doublons manuellement
-- (fusionner ou supprimer le bon côté) avant de lancer cette migration.
DROP INDEX IF EXISTS idx_leads_user_website;

CREATE UNIQUE INDEX idx_leads_user_website
  ON leads (
    user_id,
    LOWER(
      REGEXP_REPLACE(
        REGEXP_REPLACE(
          REGEXP_REPLACE(LOWER(website), '^https?://', ''),
        '^www\.', ''),
      '/+$', '')
    )
  );
