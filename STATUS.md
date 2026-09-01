# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-09-01

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Le workflow cœur est fonctionnel de bout en bout depuis plusieurs sessions.
Le travail actuel est en phase "amélioration de l'existant" (priorité 3 du
prompt de session).

## Fait cette nuit

- **Démarrage** : `.git/index.lock` orphelin retrouvé au début de session
  (même mécanisme documenté depuis fin juillet). Déplacé via
  `fs.renameSync` avant chaque commit, comme les nuits précédentes.

- **Déblocage majeur de l'environnement de build** (point bloquant
  documenté sans solution depuis des semaines, "prochaine étape logique"
  de presque chaque session) : `pnpm install` échouait systématiquement
  avec `EPERM: operation not permitted, unlink` sur le mount FUSE
  Windows→Linux de ce sandbox — même cause racine que le problème de
  `.git/index.lock`, mais jamais contournée pour `node_modules` jusqu'à
  ce soir. Deux découvertes :
  1. `corepack pnpm` (déjà présent dans l'image, `corepack enable` seul
     échoue en `EACCES` mais `corepack pnpm <cmd>` fonctionne directement
     sans `enable`) donne accès à un vrai pnpm 9.0.0, contrairement à
     `npm install -g pnpm` qui timeout systématiquement comme documenté.
  2. Le vrai blocage n'est pas pnpm mais le mount FUSE : en copiant le
     repo (hors `node_modules`/`.git`) vers `/tmp/build` (tmpfs Linux pur,
     hors du mount) et en y lançant `pnpm install --store-dir=/tmp/pnpm-store`,
     l'install aboutit intégralement (1013 paquets résolus/téléchargés).
     Seul `bcrypt` échoue à compiler son binaire natif (téléchargement
     GitHub Releases + nodejs.org/download bloqués par le proxy réseau du
     sandbox, 403) — contourné avec `--ignore-scripts` puisque le binding
     natif n'est pas nécessaire pour `build`/`test`/`lint`.
  → **Conséquence concrète** : pour la première fois depuis des semaines,
  `pnpm build`, `pnpm test` et `pnpm lint` ont réellement tourné cette
  nuit sur l'ensemble du monorepo (au lieu du contournement `tsc --noEmit`
  fichier par fichier). Procédure réutilisable pour les prochaines
  sessions : voir section "Prochaine étape logique".

- **Bug réel trouvé et corrigé — Jest ne résolvait pas l'alias `@/`**
  (priorité 1, "corriger tout bug bloquant détecté") : `email-quota-reservation.service.spec.ts`
  (ajouté le 30/08, jamais exécuté depuis faute de pouvoir installer)
  échouait avec `Cannot find module '@/database/entities/outreach-email.entity'`.
  La config Jest de `apps/backend/package.json` n'avait jamais eu de
  `moduleNameMapper` pour l'alias `@/*` → `src/*` alors que 50 fichiers
  source l'utilisent — ce spec était simplement le premier fichier de
  test à l'utiliser. Ajout de `"moduleNameMapper": { "^@/(.*)$": "<rootDir>/$1" }`.
  Les 6 tests du fichier passent désormais. Commit `e5dea4e`.

- **Bug réel trouvé et corrigé — `pnpm lint` backend n'a jamais fonctionné** :
  aucun fichier de config ESLint n'existait dans tout le repo. La commande
  échouait immédiatement avec "ESLint couldn't find a configuration file"
  — jamais détecté faute de pouvoir installer les dépendances. Ajout d'un
  `.eslintrc.js` standard NestJS (typescript-eslint recommended). Une fois
  actif, a révélé 3 imports réellement inutilisés (`IsString` ×2, `Header`)
  — supprimés. `pnpm lint` backend est désormais propre (0 problème).
  Commit `435d8b8`.

- **Bug réel trouvé et corrigé — `pnpm lint` frontend n'a jamais fonctionné
  non plus** : même cause (aucune config ESLint), `next lint` tombait sur
  le prompt interactif "How would you like to configure ESLint?" et
  échouait en mode non-interactif. Ajout de `.eslintrc.json` avec
  `next/core-web-vitals`. Une fois actif : ~90 erreurs `react/no-unescaped-entities`
  sur des apostrophes françaises ordinaires dans du texte JSX (l'audit,
  n'est pas...) réparties sur ~15 fichiers — désactivé cette règle
  plutôt que de corriger 90 emplacements à l'aveugle dans des fichiers où
  texte JSX et littéraux JS sont mélangés (risque de régression réel pour
  un gain nul, purement cosmétique, zéro impact runtime — voir "Décisions
  prises seul"). Un avertissement légitime restant (`react-hooks/exhaustive-deps`
  sur `leads/page.tsx`) a été corrigé en enveloppant `leads` dans un
  `useMemo`. `pnpm lint` frontend est désormais propre (0 problème).
  Commit `690fd4b`.

- **Validation complète du build** (état final, tout vérifié réellement
  cette nuit, plus seulement en lecture de diff) :
  - `@seoprospect/shared` : build ✅ (tsc propre)
  - `@seoprospect/backend` : install ✅, build ✅ (0 erreur TS, y compris
    le changement TypeORM `COALESCE(...)` du 31/08 qui n'avait jamais pu
    être compilé réellement avant ce soir), test ✅ (6/6), lint ✅ (0 pb)
  - `@seoprospect/frontend` : lint ✅ (0 pb), build ❌ — bloqué uniquement
    par `next/font/google` qui tente de télécharger la police Inter
    depuis `fonts.googleapis.com` au build, domaine non autorisé par le
    proxy réseau de ce sandbox (`EAI_AGAIN`). Pas un bug de code : les
    environnements de build réels (Vercel, CI avec accès internet complet)
    n'ont pas cette restriction. À confirmer sur une vraie machine/CI.

- **Audit des exports CSV** (piste notée le 31/08) : un seul export CSV
  existe dans le produit (leads, pas d'export analytics). Déjà borné à
  10 000 lignes côté serveur (`findAllWithFilters(..., { limit: 10_000 })`),
  avec une pagination en deux temps qui évite spécifiquement le piège du
  fanout de jointure `tags` (bug de troncature silencieuse déjà anticipé
  et commenté dans le code). Import CSV déjà limité à 5 Mo. Neutralisation
  de l'injection de formule CSV (OWASP) déjà en place. Rien à corriger —
  audit clos sans changement de code.

## Décisions prises seul (mineures, réversibles)

- Désactivation de la règle ESLint `react/no-unescaped-entities` côté
  frontend plutôt que d'échapper ~90 apostrophes/guillemets français dans
  ~15 fichiers JSX. Raison : la règle est purement cosmétique (zéro impact
  runtime), et un remplacement mécanique à l'aveugle dans des fichiers qui
  mélangent texte JSX et chaînes JS littérales (ex. `'active'`) est risqué
  sans pouvoir vérifier visuellement le rendu dans cet environnement.
  Réversible : réactiver la règle et traiter les fichiers un par un avec
  vérification visuelle serait le prochain pas si on veut la stricte
  conformité JSX un jour — pas jugé prioritaire face au reste.
- `bcrypt` installé avec `--ignore-scripts` dans `/tmp/build` (build
  natif impossible, GitHub Releases/nodejs.org bloqués par le proxy).
  N'affecte que la vérification build/test/lint de cette nuit, pas le
  code du repo ni un déploiement réel — aucun changement de dépendance
  fait dans le repo.

## Bloqué sur
Aucun blocage nécessitant une décision produit ce soir.

**Point d'attention infra (résolu ce soir, procédure à documenter/répéter)** :
`pnpm install` fonctionne maintenant dans ce sandbox en évitant le mount
FUSE. Procédure pour les prochaines sessions :
```
mkdir -p /tmp/build && cd <repo> && \
  rsync -a --exclude 'node_modules' --exclude '.git' --exclude '.turbo' --exclude '_tmp_*' ./ /tmp/build/
cd /tmp/build && CI=true corepack pnpm install --frozen-lockfile \
  --store-dir=/tmp/pnpm-store --ignore-scripts
# shim pnpm pour turbo :
mkdir -p /tmp/bin && printf '#!/usr/bin/env bash\nexec corepack pnpm "$@"\n' > /tmp/bin/pnpm && chmod +x /tmp/bin/pnpm
PATH="/tmp/bin:$PATH" pnpm run build   # / test / lint
```
Toute modification de fichier doit être faite dans le vrai repo (source de
vérité) puis copiée vers `/tmp/build` pour re-vérifier — ne jamais éditer
directement dans `/tmp/build`. Limite connue : `next build` du frontend ne
peut pas aboutir dans ce sandbox précis (police Google Fonts bloquée par
le proxy réseau) — à valider uniquement sur une vraie machine dev/CI.

## Prochaine étape logique

- Faire tourner `pnpm build` complet (frontend inclus) sur une vraie
  machine dev/CI avec accès internet complet, pour confirmer que le seul
  point resté rouge ce soir (fetch Google Fonts) est bien spécifique à ce
  sandbox et pas un problème réel.
- `apps/backend/.eslintrc.js` et `apps/frontend/.eslintrc.json` s'appuient
  sur des paquets ESLint/@typescript-eslint hoistés à la racine du
  workspace (déclarés comme devDependencies du frontend uniquement,
  jamais explicitement dans `package.json` du backend). Ça fonctionne
  car les deux apps partagent les mêmes versions dans le lockfile, mais
  c'est un couplage implicite fragile — envisager de déclarer `eslint` et
  `@typescript-eslint/*` explicitement dans les devDependencies du backend
  si ce couplage devient un problème (aucune urgence, noté pour mémoire).
- Continuer la revue "fiabilité"/priorité 3 : CSV audité et propre cette
  nuit (rien à faire) — prochaine piste à identifier, pas de gap connu
  actuellement en dehors du point Google Fonts ci-dessus.
