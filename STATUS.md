# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-08-31

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Le workflow cœur est fonctionnel de bout en bout depuis plusieurs sessions.
Le travail actuel est en phase "amélioration de l'existant" (priorité 3 du
prompt de session) : fiabilité, sécurité, cohérence UI/UX — pas de nouvelle
brique manquante identifiée dans le flux principal.

## Fait cette nuit

- **Démarrage** : `.git/index.lock` orphelin retrouvé de nouveau au tout
  début de session (même mécanisme documenté les 29/08 et 30/08 — recréé à
  chaque commande git écrivante sur ce mount FUSE, `unlink` échoue en
  `EPERM` mais la commande aboutit quand même). Déplacé via `fs.renameSync`
  avant chaque `git add`/`git commit` comme les nuits précédentes. Point
  nouveau ce soir : `.git/objects/**/tmp_obj_*` et `.git/HEAD.lock`
  produisent le même warning `unable to unlink` à chaque commit (sans
  bloquer l'opération, `exit 0`) — probablement la même cause racine
  (mount FUSE Windows→Linux qui refuse l'unlink sur fichiers tout juste
  fermés). Les fichiers `.git/index.lock.orphan*`/`.git/index.lock.bak*`
  accumulés par les sessions précédentes n'ont pas été nettoyés (même
  `EPERM` sur `rm`) — cruft inoffensif mais qui grossit, pas traité ce soir
  (hors scope, pas de risque fonctionnel).

- **Vérification build** : `pnpm` reste impraticable dans ce sandbox (le
  `node_modules` déjà présent sur le mount contient des symlinks `pnpm`
  cassés — `EIO` sur `readlink`/`ls`, pas de `.pnpm` store — et `npm
  install -g pnpm --prefix ~/.npm-global` a timeout deux fois de suite,
  contrairement à `npm install -g typescript` qui a fonctionné en ~13s une
  fois le bon `--prefix` utilisé). Confirmé qu'il ne s'agit pas d'une
  régression du code mais de la même limitation d'environnement que les
  sessions précédentes documentent depuis des semaines — pas re-creusé
  davantage cette nuit pour ne pas tourner en boucle sur un point déjà
  bien caractérisé. Contournement utilisé (identique aux nuits
  précédentes) : `tsc --noEmit` (TypeScript global 7.x, `--moduleResolution
  bundler`) fichier par fichier sur tout ce qui a été modifié → aucune
  erreur de syntaxe (TS1xxx) ni de faute de frappe évidente (TS2551/2552),
  bruit résiduel attendu (TS2307 imports non résolus faute de
  `node_modules`) ignoré comme documenté. Relecture manuelle complète du
  diff en complément (voir ci-dessous).

- **P3 — Pagination manquante sur l'historique des relances** (point
  explicitement laissé en suspens le 30/08 dans "Prochaine étape
  logique") : `GET /followups` sans filtre (utilisé uniquement par l'onglet
  Historique du centre de relances) rapatriait TOUTES les relances
  SENT/SKIPPED/CANCELLED d'un compte depuis sa création, sans limite —
  filtrage (`status !== 'SCHEDULED'`) et tri (plus récent d'abord) faits
  côté client sur la totalité du payload. Sur un compte actif de longue
  date, ce volume grossit indéfiniment (même famille de dette que le
  Kanban avant `KANBAN_LEAD_LIMIT`, corrigé le 30/07). Contrairement à ce
  qui avait été supposé le 30/08 ("au moins 5 call-sites frontend"),
  l'audit complet des call-sites cette nuit (`grep` sur `/followups` et
  `getFollowUps`) montre en réalité seulement 3 appels réels à l'API : le
  dashboard (`status=SCHEDULED&due=true`, déjà borné naturellement), l'onglet
  "À venir" (`status=SCHEDULED`, déjà borné), et l'onglet "Historique" (sans
  filtre — le seul à risque). Les 5 autres fichiers qui matchaient
  `followups` étaient des `invalidateQueries` (invalidation de cache
  React Query), pas des appels réseau. Corrigé en ajoutant un paramètre
  `history` sur `FilterFollowUpsDto` : exclut `SCHEDULED`, trie par
  `COALESCE(fu.executedAt, fu.scheduledAt) DESC` et borne à 200 résultats
  côté backend (`FollowupsService.HISTORY_LIMIT`, même principe que
  `PipelineService.KANBAN_LEAD_LIMIT`). Le frontend (`followups/page.tsx`)
  appelle désormais `GET /followups?history=true` et consomme la liste
  déjà filtrée/triée — suppression du `.filter().sort()` client devenu
  redondant. Fichiers : `dto/followup.dto.ts`, `followups.service.ts`,
  `followups.controller.ts`, `apps/frontend/app/(dashboard)/followups/page.tsx`.
  Commit `85d21bb`.

## Décisions prises seul (mineures, réversibles)

- Pas de bandeau "N plus anciennes non affichées" pour l'historique des
  relances (contrairement au Kanban qui a un bandeau `truncated` + compteur
  total). Raison : ajouter cette info nécessiterait de changer la forme de
  réponse de `GET /followups` (array → `{items, truncated, total}`) pour
  un seul des 3 usages de l'endpoint, ce qui complique le contrat pour un
  gain UX mineur — 200 relances terminées les plus récentes couvrent
  largement l'usage réel (vérifier qu'une relance précise est bien partie),
  contrairement au Kanban où des leads WON/LOST actionnables pouvaient
  disparaître de la vue active. Réversible si le besoin se confirme : il
  suffirait de répliquer exactement le pattern `truncated` du Kanban.
- Pas de mise à jour de `DAILY_LOG.md` ce soir. Le fichier n'a pas été
  touché depuis le 29/08 (dernière entrée `[2026-08-29]`) alors que
  `STATUS.md` a été créé précisément cette nuit-là pour remplacer ce
  suivi — traité comme un journal historique figé plutôt qu'une convention
  encore active. À confirmer avec Yacine si un archivage explicite est
  souhaité, mais pas bloquant.

## Bloqué sur
Aucun blocage nécessitant une décision produit ce soir.

**Point d'attention infra (persistant, inchangé)** : voir "Vérification
build" ci-dessus — `pnpm install` complet toujours impraticable dans ce
sandbox, `tsc`/`jest` complets toujours inexécutables. Le fichier de test
ajouté le 30/08 (`email-quota-reservation.service.spec.ts`) n'a toujours
jamais tourné dans ce sandbox — reste à valider sur une vraie machine dev.

## Prochaine étape logique

- Faire tourner `pnpm install` + `pnpm test` + `pnpm build` sur une vraie
  machine dev dès que possible — priorité inchangée depuis plusieurs
  sessions, nécessaire pour valider tout ce qui n'a pu être vérifié que
  manuellement (syntaxe seule) dans ce sandbox, notamment le test du
  30/08 et le changement de requête TypeORM de ce soir (vérifier en
  particulier que `COALESCE(fu.executedAt, fu.scheduledAt)` dans
  `orderBy()` est bien accepté tel quel par la version de TypeORM du
  projet — la syntaxe est standard mais n'a pas pu être exécutée contre
  une vraie base Postgres cette nuit).
- Vérifier en conditions réelles (compte de test avec un historique de
  relances déjà volumineux) que l'onglet Historique affiche bien les 200
  plus récentes dans le bon ordre, et que le compteur du badge d'onglet
  (`history.length`) reste cohérent avec ce qui est réellement affiché.
- Continuer la revue "fiabilité" de priorité 3 : pas d'autre gap de
  pagination/borne identifié ce soir en dehors de celui traité — prochaine
  passe pourrait cibler les exports CSV (leads/analytics) pour vérifier
  qu'ils ont bien une borne raisonnable, non auditée récemment.
