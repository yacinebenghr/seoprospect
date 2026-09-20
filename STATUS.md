# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-09-20

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Workflow cœur fonctionnel de bout en bout. Cette nuit a traité le dernier point
de conformité ouvert — les pages légales —, qui bloquait la mise en vente et ne
demandait aucune clé API.

## Fait cette nuit

- **Démarrage sain.** HEAD = `2862699`, `git status` propre, conforme à
  STATUS.md. Build et tests relancés avant de toucher au code : shared ✅,
  backend build ✅, **205/205 tests** ✅. Aucune régression à corriger.

- **⚑ PAGES LÉGALES — les trois documents, écrits d'après le code.** Commit
  `57ebe10`. Nouveau groupe de routes `(legal)`, indexable (contrairement au
  groupe `(public)`, en `noindex` parce que ses pages ne concernent qu'un
  destinataire précis) : `/mentions-legales`, `/cgv`, `/confidentialite`.
  Aucune collision de route (vérifié sur les 20 routes du produit).

- **Ces textes ne sortent pas d'un modèle, ils décrivent le produit réel.**
  C'est le point qui justifie le temps passé : un modèle générique aurait
  promis des choses que le code ne tient pas, et manqué celles qui comptent.
  - **CGV** : quotas *journaliers* (et non mensuels) conformes à `PLAN_QUOTAS` ;
    dépassement = refus, jamais de facturation supplémentaire ; paiement
    intégralement délégué à Stripe, aucune donnée de carte stockée ;
    **résiliation effective au terme de la période payée**, ce que fait
    réellement `cancel_at_period_end` — et non « remboursement au prorata »,
    que le code ne sait pas faire. Les prix ne sont **pas** recopiés : ils
    vivent chez Stripe, les CGV renvoient à la page Tarifs. Un tarif figé dans
    un contrat et démenti par la page de vente est un piège.
  - **Politique de confidentialité** : structurée autour des **deux casquettes**
    de l'éditeur — responsable de traitement pour ses clients, **sous-traitant**
    pour les prospects que ceux-ci y déposent. Ce n'est pas une subtilité
    rédactionnelle : cela détermine à qui une personne démarchée doit adresser
    sa demande d'effacement (au client, pas à l'éditeur), et c'est précisément
    ce qu'un modèle générique ne dit pas. Elle énonce aussi **ce qui n'est PAS
    transmis au modèle** — email, téléphone, LinkedIn du prospect ne partent
    dans aucun prompt, vérifié ligne à ligne dans
    `direct-processor.service.ts`. ⚠️ Si les prompts changent, ce paragraphe
    change.
  - **Mentions légales** : contenu de l'article 6 III de la LCEN, hébergeur
    compris.

- **Le dispositif anti-oubli, qui est le vrai livrable.** `lib/legal.ts` porte
  l'identité de l'éditeur en source unique (les mêmes SIRET et adresse
  apparaissent dans les trois documents ; recopiés, ils divergeraient à la
  première correction — et une divergence là n'est pas une coquille, c'est une
  information légale fausse). Les 11 champs encore vides valent la sentinelle
  `TO_FILL`, qui **s'affiche comme un marqueur lisible**, et un **bandeau en
  tête de page annonce que le document est incomplet — en production comprise**.
  C'est délibéré : le risque réel n'est pas d'avoir des trous, c'est de mettre
  en vente sans que personne ne les voie. Une page visiblement provisoire vaut
  mieux qu'une page silencieusement fausse.

- **Liens de conformité ajoutés là où ils manquaient** : colonne « Légal » du
  footer (grille passée en `md:3 / lg:5`, 5 colonnes ne tiennent pas sur
  tablette), **mention d'acceptation sur le formulaire d'inscription** (il n'y
  en avait aucune — 0 occurrence de « CGV » ou « conditions » dans tout le
  frontend), et renvoi depuis la page de désinscription.

- **⚑ Lien confidentialité au pied de CHAQUE email de prospection.** Commit
  `e1f5a88`. Le lien de désinscription dit comment faire cesser les envois ; il
  ne dit pas d'où vient l'adresse. C'est la seconde question d'un prospect
  démarché à froid, et l'obligation d'information de l'**article 14 du RGPD** y
  répond — le pied de page est le seul endroit où elle peut tenir, le
  destinataire n'ayant aucun compte. Posé dans `ProspectMailerService`, donc
  email initial **et** trois relances, sans second site de dispatch.
  Désinscription d'abord (c'est ce que la personne cherche), confidentialité
  ensuite, **chacun sur sa ligne** — deux URLs sur une même ligne se font
  agréger par les clients mail qui auto-détectent les liens.

- **Refactoring au passage, qui a révélé un bug.** Commit `f5a9815`.
  `frontendUrl` était relu et recomposé dans **quatre** services (`audits`,
  `auth`, `billing`, `unsubscribe`) avec deux variantes du même `replace` —
  et **`billing` oubliait de retirer le slash final** : un `FRONTEND_URL`
  renseigné avec un `/` produisait des URLs Stripe en
  `https://app.io//settings`. Extraction de `common/utils/public-url.util.ts`
  (`frontendBaseUrl`, `buildPublicUrl`, `PUBLIC_ROUTES`), correct partout.
  `PUBLIC_ROUTES` nomme en un seul endroit les chemins frontend que le backend
  doit connaître : un renommage de route côté Next ne peut plus casser
  silencieusement un lien **déjà parti dans une boîte mail**, où il n'est plus
  corrigeable.

- **19 tests ajoutés** (205 → **224**) : 11 sur `public-url.util`, 8 sur le pied
  de page. Le mock de configuration de `prospect-mailer.service.spec.ts` est
  devenu **sensible à la clé** — le service lit désormais `sendgrid` (un objet)
  et `frontendUrl` (une chaîne), qu'un `mockReturnValue` global confondait ;
  c'était un faux vert en puissance.

- **Vérifiés contre 6 mutations backend**, chacune fait tomber au moins un test :
  lien confidentialité retiré (8 échecs), ordre des deux liens inversé, liens
  fusionnés sur une ligne, slash final non retiré (5), slash initial non ajouté,
  route `/confidentialite` renommée (6). Tout revert, 224/224 après.

- **⚑ `scripts/verifier-pages-legales.cjs` — le filet qui manquait.** Commit
  `823fe23`. `next build` est indisponible ici et **le typecheck ne prouve rien
  sur le rendu** : une page légale peut compiler parfaitement et afficher
  `__TO_FILL__` en clair à un visiteur. Le script transpile les `.tsx` avec
  l'API TypeScript, bouchonne `next/link` et `lucide-react`, rend les trois
  pages avec `react-dom/server`, puis contrôle le HTML obtenu (12 contrôles :
  fuite de sentinelle, cohérence du bandeau avec l'état réel de `LEGAL_ENTITY`,
  liens croisés, clauses dont l'absence serait un vrai problème). **Vérifié
  contre 5 mutations**, dont le **contrôle inverse** (bandeau masqué alors que
  des champs manquent → échec, comme attendu) et un cas qui doit *passer* (un
  champ rempli sur onze → le bandeau reste). Sortie 0/1, utilisable en CI.

- **Validation réellement exécutée sur l'arbre commité** (réinstallé de zéro) :
  shared build ✅ · backend build ✅ / test ✅ **224/224** (205 avant) / lint ✅
  0 warning · frontend lint ✅ 0 warning · frontend `tsc --noEmit` ✅ **0
  erreur** · `pnpm test:migrate` ✅ 20/20 · `verifier-pages-legales` ✅ 12/12.
  **Aucune migration cette nuit** — rien à jouer en base.

## Décisions prises seul (mineures, réversibles)

- **Les documents utilisent « AuditFlow ».** Le produit s'appelle AuditFlow sur
  la page d'accueil et dans le brief, mais **SEOProspect** dans le layout
  racine, les métadonnées et les pages publiques. Un document légal ne peut pas
  hésiter entre deux noms : `BRAND` dans `lib/legal.ts` tranche. ⚠️
  L'unification du reste du produit est un chantier distinct, purement
  mécanique, à faire un jour — pas cette nuit, il aurait éclipsé la conformité.
- **Groupe `(legal)` indexable**, contrairement à `(public)`. Des mentions
  légales introuvables par un moteur de recherche remplissent mal leur office.
- **Mention d'acceptation à l'inscription plutôt que case à cocher.** Le bouton
  porte l'engagement, la mention est juste au-dessus, les deux liens sont
  accessibles avant le clic. Une case obligatoire ajoute une friction sans rien
  apporter de plus sur le plan probatoire pour un contrat B2B. Réversible en
  cinq minutes si Yacine préfère la case.
- **Bandeau « incomplet » visible en production**, pas seulement en
  développement — voir le raisonnement ci-dessus. Il disparaît tout seul dès que
  les 11 champs sont renseignés (comportement testé dans les deux sens).
- **Prix absents des CGV**, renvoi à la page Tarifs. Ils vivent chez Stripe ; un
  tarif figé dans un contrat et démenti par la page de vente est un piège.
- **Suppression de compte annoncée « sur demande à privacy@ »** et non comme un
  bouton : le produit n'a **aucune** fonction de suppression de compte (0
  occurrence). Ne pas promettre ce qui n'existe pas.
- **Registre des désinscriptions annoncé comme conservé sans limitation de
  durée**, assumé et expliqué dans la politique : c'est la seule façon
  qu'une adresse désinscrite ne soit pas re-sollicitée après un nouvel import.
- **`contactEmail` / `privacyEmail` laissés aux valeurs `@seoprospect.io` déjà
  présentes dans le footer** plutôt que marqués `TO_FILL` : ces adresses sont
  déjà publiées, les marquer aurait créé un faux manque.

## Bloqué sur
Aucun blocage nécessitant une décision produit.

⚠️ **11 informations légales à renseigner par Yacine dans
`apps/frontend/lib/legal.ts`** (le script les liste) : dénomination sociale,
forme juridique, capital social, SIRET, numéro de TVA, RCS, adresse du siège,
directeur de la publication, nom / adresse / téléphone de l'hébergeur. Tant
qu'elles manquent, le bandeau s'affiche sur les trois pages — c'est voulu.

**Postgres réel dans le sandbox** (procédure inchangée, non utilisée cette nuit —
aucune migration) :
```
mkdir -p /tmp/pgtry && cd /tmp/pgtry && npm init -y && npm i @embedded-postgres/linux-x64 pg
BIN=/tmp/pgtry/node_modules/@embedded-postgres/linux-x64/native/bin
$BIN/initdb -D /tmp/pgtry/data -U postgres -A trust
$BIN/pg_ctl -D /tmp/pgtry/data -o "-p 55432 -k /tmp/pgtry -h 127.0.0.1" -l /tmp/pgtry/pg.log start
```
⚠️ Le serveur **ne survit pas d'un appel bash à l'autre** : refaire le
`pg_ctl … start` (idempotent) en tête de chaque commande qui en a besoin.
⚠️ Pas de `psql` dans le paquet. Le shim de découpage SQL est **non versionné,
à réécrire** (`/tmp/runmig.js`) : respecter le dollar-quoting, ne pas jeter une
instruction précédée d'un commentaire. Un `split(';')` naïf échoue sur les
apostrophes des commentaires français.

**Typecheck frontend** (le vrai garde-fou, `next build` restant impossible ici
faute d'accès à Google Fonts) :
```
cd $BUILD/apps/frontend && node $BUILD/node_modules/.pnpm/typescript@5.7.2/node_modules/typescript/bin/tsc --noEmit
```

**Rendu des pages légales** (complète le typecheck, qui ne voit pas le rendu) :
```
cd $BUILD/apps/frontend && node ../../scripts/verifier-pages-legales.cjs
```
💡 La technique est réutilisable pour **n'importe quelle page Next** : transpile
TypeScript → stub `next/link` + `lucide-react` → `react-dom/server`. C'est le
seul moyen de tester un rendu frontend dans ce sandbox.

**Point d'attention infra (connu, contourné).** Le mount FUSE Windows→Linux
interdit `unlink` : git (`*.lock`, `tmp_obj_*`), `pnpm install` et toute
suppression de fichier échouent en `Operation not permitted`.
```
# 1. Avant CHAQUE commande git qui écrit (add, commit) : renommer les *.lock
node -e 'const fs=require("fs"),p=require("path");const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=p.join(d,e.name);if(e.isDirectory())walk(f);else if(e.name.endsWith(".lock")){try{fs.renameSync(f,f+".stale-"+Date.now());}catch{}}}};walk(".git")'
git add <fichiers>   # puis re-renommer les locks, puis :
git -c core.fsync=none commit -F <fichier-message>   # message HORS du mount, ex. $HOME/msgs/

# 2. Build/test/lint : hors du mount
BUILD=$HOME/build   # PAS /tmp/build (appartient à une session précédente)
rsync -a --exclude node_modules --exclude .git --exclude .turbo \
      --exclude '_tmp_*' --exclude dist --exclude .next ./ $BUILD/
cd $BUILD && CI=true corepack pnpm install --frozen-lockfile \
      --store-dir=$HOME/pnpm-store --ignore-scripts
corepack pnpm --filter @seoprospect/shared build   # TOUJOURS en premier
```
⚠️ `--exclude dist` est indispensable (`packages/shared/dist` gitignoré et
périmé écraserait le build frais). Les warnings `unable to unlink tmp_obj_*`
pendant un commit sont inoffensifs — le commit aboutit.
⚠️ Piège de mutation testing (vérifié le 19/09, confirmé) : ne **jamais** muter
avec `if (false)` — TypeScript réinitialise le narrowing dans le code mort, la
compilation échoue et le lot de tests **ne s'exécute pas**. Un « 131 passed » au
lieu de « 224 » n'est pas un test qui passe. Utiliser
`&& process.env['NEVER_SET_XZ'] === '1'` (faux à l'exécution, non repliable à la
compilation), ou muter une valeur plutôt qu'une condition.

## Constats de l'audit produit du 18/09 — état au 20/09

- ~~Aucun mécanisme de désinscription~~ — **FAIT le 19/09**.
- ~~Aucune page légale~~ — **FAIT cette nuit** (3 pages, liens, script de
  vérification). Reste 11 champs à renseigner par Yacine, non bloquants pour le
  développement.
- **Aucune vérification d'email à l'inscription.** Devient le n°1 des points de
  conformité/qualité ouverts.
- **Aucun test au niveau HTTP** — les 224 tests sont tous sous le contrôleur.
  C'est l'explication structurelle du bug DISCOVERY. `billing` (572 lignes) et
  `auth` (356 lignes) ont toujours zéro test.
- **Le CI ne construit pas le frontend** (lint + test seulement).
- **Ni cache de prompt ni Batch API** dans les appels Claude. L'appel est un
  simple message `user` sans bloc `system` : le cache n'est pas structurellement
  possible sans refactoring. Le coût réel n'a jamais été mesuré.
- **Aucune fonction de suppression de compte** (constat nouveau, relevé en
  rédigeant la politique de confidentialité — voir « prochaine étape » n°4).
- **`.env` : `SENDGRID_FROM_EMAIL` vide** → l'envoi d'email est désactivé en
  l'état. `PAGESPEED_API_KEY` vide, `GOOGLE_PLACES_API_KEY` absent, Stripe en
  `sk_test`.
- **`api.anthropic.com`, `googleapis.com` et SendGrid sont bloqués par le proxy
  du sandbox.** La clé de Yacine n'est donc ni validée ni invalidée ici (une
  clé volontairement invalide renvoie le MÊME 401 en `text/plain`). Seuls
  `github.com` et `anthropic.com` sont joignables.
- **`bcrypt` incompilable dans ce sandbox** → l'API HTTP ne démarre pas.
  Contournement qui fonctionne : `NestFactory.createApplicationContext` sans
  `AuthModule`. ⚠️ C'est le principal obstacle aux tests HTTP ci-dessous — le
  traiter en premier, probablement en remplaçant `bcrypt` par `bcryptjs` (pur
  JS, même format de hash, donc compatible avec les hachages existants).
- **Nom du produit incohérent** : AuditFlow / SEOProspect selon les écrans.
- ✅ **Déjà vérifié, ne pas refaire** : la chasse aux divergences d'enums de la
  famille DISCOVERY est close (les 6 enums partagés sont alignés).
- ✅ **Déjà vérifié, ne pas refaire** : le chemin baseline du runner de
  migrations est validé contre un vrai Postgres (18/09).

## Prochaine étape logique

1. **Tests HTTP de bout en bout** — c'est désormais le filet le plus rentable,
   et le seul qui aurait attrapé DISCOVERY. Monter l'app Nest complète avec
   supertest sur un vrai Postgres (procédure ci-dessus), appels externes
   bouchonnés, et exercer inscription → lead → audit → message → envoi →
   **désinscription**. ⚠️ Commencer par débloquer `bcrypt` (piste `bcryptjs`
   ci-dessus), sans quoi `AuthModule` ne se charge pas. Vérifier en particulier
   que la route publique de désinscription répond vraiment au **POST one-click
   de Gmail** : le contournement du `forbidNonWhitelisted` global n'est
   aujourd'hui validé que par lecture du code, jamais par un appel réel.
2. **Tests sur `billing` et `auth`** (928 lignes cumulées, zéro test) — le
   chemin de l'argent et la porte d'entrée, avant qu'un vrai paiement passe.
   Le refactoring `frontendBaseUrl` de cette nuit a touché `billing` sans aucun
   test pour l'attraper ; il n'a été validé que par le typage et la lecture.
3. **Exposer la désinscription dans l'interface du client** : un prospect
   désinscrit est aujourd'hui invisible depuis la fiche lead et le pipeline.
   L'utilisateur ne l'apprend qu'en voyant son envoi refusé. Un badge sur la
   fiche et un filtre dans la liste suffiraient. Petit, fini, testable en une
   session.
4. **Suppression de compte en libre-service.** La politique de confidentialité
   publiée cette nuit annonce une suppression « sur demande » ; c'est honnête
   mais faible, et le RGPD attend mieux d'un produit qui traite des données de
   tiers. Sa mise en œuvre devra préserver `outreach_recipients` (voir la
   section 6 de la politique) — le registre des désinscriptions survit à tout.
5. **Vérification d'email à l'inscription** — premier point de conformité
   restant, et première barrière anti-abus d'un outil d'envoi.
6. Refactorer le prompt Claude en bloc `system` stable pour rendre le cache de
   prompt possible, puis mesurer le coût réel sur une dizaine d'audits.
7. Faire construire le frontend par le CI, et **y ajouter
   `verifier-pages-legales.cjs`** (le typecheck est vert, c'est le moment de
   verrouiller avant qu'il ne redérive).
8. **Unifier le nom du produit** (AuditFlow / SEOProspect) — mécanique, sans
   risque, à caser dans une session creuse.
9. Vérifier si d'autres requêtes SQL brutes n'ont jamais été exécutées (reporté
   du 16/09). Commencer par les `.query(` bruts hors du reaper.
10. Piste UI restante : la page Découverte ne montre rien de ce que le lead
    devient ensuite.
11. `next build` complet à valider sur une machine avec accès internet.
12. Mémo sans urgence : `apps/backend/.eslintrc.js` s'appuie sur des paquets
    ESLint hoistés déclarés uniquement en devDependencies du frontend.

## Ce qui attend Yacine (hors du périmètre des sessions autonomes)

Rien de ceci ne bloque le développement, mais tout bloque la mise en vente :

1. ⚑ **Les 11 informations légales de `apps/frontend/lib/legal.ts`** (nouveau
   cette nuit). Cinq minutes, aucune compétence technique : ce sont les
   informations du Kbis, plus le nom / l'adresse / le téléphone de
   l'hébergeur. Le bandeau « document en cours de finalisation » disparaît tout
   seul une fois le fichier rempli.
2. **Relecture des CGV et de la politique de confidentialité par un juriste.**
   Elles sont rédigées avec soin et collent au code, mais elles engagent
   l'entreprise — c'est le seul livrable de ces sessions qui mérite un avis
   extérieur avant publication.
3. `SENDGRID_FROM_EMAIL` + **authentification du domaine (SPF/DKIM)**, d'autant
   plus utile que les en-têtes `List-Unsubscribe` sont en place, les deux
   jouant sur la même réputation d'expéditeur.
4. `GOOGLE_PLACES_API_KEY`, `PAGESPEED_API_KEY`, Stripe en mode live.
5. **Lancer le produit une fois de bout en bout avec de vraies clés**
   (`scripts/essai-bout-en-bout.mjs` est là pour ça).
