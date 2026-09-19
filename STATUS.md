# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-09-19

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Workflow cœur fonctionnel de bout en bout. Cette nuit a traité la priorité
explicite de Yacine (désinscription + conformité) — le bloqueur n°1 identifié
par l'audit produit du 18/09 avant toute facturation.

## Fait cette nuit

- **Démarrage sain.** HEAD = `60aa240`, `git status` propre, conforme à
  STATUS.md. Build et tests relancés avant de toucher au code : shared ✅,
  backend build ✅, **146/146 tests** ✅. Aucune régression à corriger.

- **⚑ DÉSINSCRIPTION — le dispositif complet, de bout en bout.** Trois commits
  (`b8…c1`, `2259a6c`, `…c3`). Le produit n'avait **aucun** mécanisme de
  désinscription (0 occurrence dans tout le code). Pour un outil de prospection
  à froid, c'est à la fois un risque réglementaire (RGPD art. 21, LCEN : moyen
  simple et gratuit de ne plus être sollicité) et un tueur de délivrabilité :
  sans lien ni en-tête `List-Unsubscribe`, le destinataire n'a que le bouton
  « Spam ». Au-delà de 0,3 % de plaintes, c'est le domaine **du client** qui
  bascule — donc son activité, donc son abonnement.

- **⚑ La prémisse de la note du 18/09 était fausse, et c'est le point
  important de la nuit.** Cette note désignait `OutreachService.sendEmail`
  comme « point de passage unique des envois » et y plaçait la garde. Il y
  avait en réalité **deux** sites de dispatch, copies quasi identiques l'une de
  l'autre : `sendEmail` (email initial) et
  `DirectProcessorService.processFollowUp` (relances J+3/J+7/J+14). Une garde
  posée à l'endroit indiqué **n'aurait protégé que l'email initial et laissé
  partir les trois relances** — précisément les envois qu'un prospect cherche à
  faire cesser. La duplication n'était pas qu'un défaut esthétique : elle
  rendait impossible toute règle transverse, et avait déjà produit un bug (les
  relances ignoraient le SMTP perso, « envoyées » en base, jamais délivrées).
  D'où l'extraction de **`ProspectMailerService`**, seul chemin par lequel un
  email de prospection peut partir, qui porte : la garde, le pied de page, les
  en-têtes. ⚠️ **Ne jamais réintroduire d'appel `sendMail`/SendGrid vers un
  prospect en dehors de ce service.**

- **Ce qui est livré, concrètement :**
  - **V30** : table `outreach_recipients`, unique sur `(user_id, LOWER(email))`
    et sur le token. Périmètre de la désinscription = **(expéditeur,
    destinataire)**, pas global (deux agences peuvent légitimement prospecter
    la même entreprise). Une ligne est créée dès le premier envoi : le lien doit
    être **stable** entre l'email initial et les relances, qui partent des jours
    plus tard.
  - **Lien en pied de chaque email** (initial ET relances) + en-têtes
    `List-Unsubscribe` et `List-Unsubscribe-Post` (RFC 8058, exigé depuis 2024
    par Gmail/Yahoo pour les expéditeurs de volume) — c'est le bouton natif
    « Se désinscrire » qui détourne du signalement « Spam ».
  - **Blocage effectif** dans `ProspectMailerService.send`, avant tout
    transport, par une `RecipientUnsubscribedError` dédiée (et non un
    `BadRequestException`) : un échec d'envoi se réessaie, une désinscription
    jamais. Le worker clôt donc la relance en SKIPPED au lieu de la laisser
    rejouer par la file indéfiniment.
  - **Annulation des relances SCHEDULED** au moment du clic — pas seulement le
    blocage de leur envoi : sinon le Centre de relances afficherait un planning
    qui ne se réalisera jamais. Couvre **tous** les leads de l'expéditeur
    portant cette adresse (un prospect peut avoir été importé deux fois, CSV
    puis Découverte).
  - **Page publique en un clic**, sans authentification, dans le groupe
    `(public)` existant — même charte, mêmes états que le rapport public.

- **59 tests ajoutés** sur la zone critique (146 → **205**), répartis entre
  `unsubscribe.service.spec.ts` et `prospect-mailer.service.spec.ts`, plus la
  spec du worker réadaptée. **Vérifiés contre 13 mutations, chacune fait tomber
  au moins un test** : garde qui ment, pied de page retiré, en-tête one-click
  retiré, en-têtes non transmis à SendGrid, garde qui détecte mais n'arrête pas
  l'envoi, token régénéré à chaque envoi, comparaison d'email sensible à la
  casse, annulation des relances supprimée, annulation étendue aux relances
  déjà envoyées, désinscription traitée comme un échec technique,
  désinscription non idempotente, `describeByToken` qui désinscrit, motif de
  skip erroné. Tout revert.

- **Une 14e mutation s'est révélée impossible** : retirer la garde « lead
  orphelin » ne compile pas (TypeScript perd le narrowing de `user`). Le
  chemin d'envoi sans expéditeur est donc fermé par le typage, pas seulement
  par un test — c'est plus solide, et il faut le savoir avant d'essayer.

- **Deux mutations écartées comme non concluantes, pas comme réussies.**
  Remplacer une condition par `if (false)` crée du code mort, où TypeScript
  **réinitialise le narrowing** : la suite échoue à compiler et le lot de tests
  ne s'exécute pas. Un « 131 passed » au lieu de « 205 » n'est pas un test qui
  passe, c'est un test qui n'a pas tourné. Utiliser
  `&& process.env['NEVER_SET_XZ'] === '1'` (faux à l'exécution, non repliable à
  la compilation) pour ce type de mutation.

- **Validation réellement exécutée** : shared build ✅ · backend build ✅ /
  test ✅ **205/205** (146 avant) / lint ✅ 0 warning · frontend lint ✅ ·
  frontend `tsc --noEmit` ✅ **0 erreur** · `pnpm test:migrate` ✅ 20/20 ·
  **chaîne V01→V30 appliquée contre un vrai Postgres** ✅ · **7 vérifications
  de comportement de V30 contre ce même Postgres** ✅ (unicité insensible à la
  casse, cloisonnement par expéditeur, unicité du token, la garde emprunte bien
  l'index, `ON DELETE CASCADE`, rejouabilité sans effet).

## Décisions prises seul (mineures, réversibles)

- **Table nommée `outreach_recipients`, pas `unsubscribes`.** Une ligne existe
  dès le premier envoi ; la nommer « désinscriptions » alors que la plupart des
  lignes n'en sont pas aurait été trompeur. C'est le registre des destinataires
  d'un expéditeur, `unsubscribed_at` en porte l'état.
- **Token stocké en base plutôt que HMAC dérivé de (user_id, email).** Le HMAC
  évite une écriture à l'envoi, mais toute rotation de `JWT_SECRET`
  invaliderait d'un coup les liens des emails **déjà partis**, dans des boîtes
  qu'on ne contrôle plus. Un lien de désinscription mort est exactement la
  faute qu'on corrige.
- **Le corps stocké dans `outreach_emails.body` reste le message sans le pied
  de page.** Le pied est une enveloppe posée uniformément par le mailer et
  reconstructible ; la réservation est de toute façon insérée avant l'envoi. À
  revoir si un jour on veut l'archive exacte de ce qui est parti.
- **Une seule garde, dans le mailer — pas de pré-vérification dans
  `sendEmail`.** Une garde anticipée aurait évité une réservation vite marquée
  FAILED (coût négligeable) au prix d'un second endroit à maintenir en accord
  avec le premier. Un seul endroit vaut mieux.
- **Lead orphelin → relance SKIPPED** (changement de comportement) : l'ancien
  code envoyait quand même et créait une ligne SENT directe. Sans expéditeur,
  ni garde ni lien possibles — l'email partirait au nom d'un compte disparu.
- **Motif de désinscription facultatif, tronqué à 1 000 caractères** plutôt que
  refusé : rien ne doit faire échouer une désinscription.
- **`@Throttle` à 20/min sur les deux routes publiques** — de quoi recharger la
  page sans peine, pas de quoi faire du bruit en base.
- **Pas de `metadata` propre à la page de désinscription** (composant client) :
  elle hérite du `noindex` du layout `(public)`, ce qui est l'essentiel.

## Bloqué sur
Aucun blocage nécessitant une décision produit.

**Postgres réel dans le sandbox** (procédure inchangée, réutilisée cette nuit) :
```
mkdir -p /tmp/pgtry && cd /tmp/pgtry && npm init -y && npm i @embedded-postgres/linux-x64 pg
BIN=/tmp/pgtry/node_modules/@embedded-postgres/linux-x64/native/bin
$BIN/initdb -D /tmp/pgtry/data -U postgres -A trust
$BIN/pg_ctl -D /tmp/pgtry/data -o "-p 55432 -k /tmp/pgtry -h 127.0.0.1" -l /tmp/pgtry/pg.log start
```
⚠️ Le serveur **ne survit pas d'un appel bash à l'autre** : refaire le
`pg_ctl … start` (idempotent) en tête de chaque commande qui en a besoin.
⚠️ Pas de `psql` dans le paquet. Le shim de découpage SQL (respect du
dollar-quoting, ne jette pas une instruction précédée d'un commentaire) a été
réécrit cette nuit dans `/tmp/runmig.js` — **non versionné, à réécrire**. Un
`split(';')` naïf échoue sur les apostrophes des commentaires français.

**Typecheck frontend** (le vrai garde-fou, `next build` restant impossible ici
faute d'accès à Google Fonts) :
```
cd $BUILD/apps/frontend && node $BUILD/node_modules/.pnpm/typescript@5.7.2/node_modules/typescript/bin/tsc --noEmit
```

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

## Constats de l'audit produit du 18/09 — état au 19/09

- ~~Aucun mécanisme de désinscription~~ — **FAIT cette nuit** (lien, en-têtes,
  blocage, annulation des relances, page publique, 59 tests).
- **Aucune page légale** (mentions légales, CGV, confidentialité) — reste le
  point de conformité ouvert, désormais le n°1.
- **Aucune vérification d'email à l'inscription.**
- **Aucun test au niveau HTTP** — les 205 tests sont tous sous le contrôleur.
  C'est l'explication structurelle du bug DISCOVERY. `billing` (572 lignes) et
  `auth` (356 lignes) ont toujours zéro test.
- **Le CI ne construit pas le frontend** (lint + test seulement).
- **Ni cache de prompt ni Batch API** dans les appels Claude. L'appel est un
  simple message `user` sans bloc `system` : le cache n'est pas structurellement
  possible sans refactoring. Le coût réel n'a jamais été mesuré.
- **`.env` : `SENDGRID_FROM_EMAIL` vide** → l'envoi d'email est désactivé en
  l'état. `PAGESPEED_API_KEY` vide, `GOOGLE_PLACES_API_KEY` absent, Stripe en
  `sk_test`.
- **`api.anthropic.com`, `googleapis.com` et SendGrid sont bloqués par le proxy
  du sandbox.** La clé de Yacine n'est donc ni validée ni invalidée ici (une
  clé volontairement invalide renvoie le MÊME 401 en `text/plain`). Seuls
  `github.com` et `anthropic.com` sont joignables.
- **`bcrypt` incompilable dans ce sandbox** → l'API HTTP ne démarre pas.
  Contournement qui fonctionne : `NestFactory.createApplicationContext` sans
  `AuthModule`.
- ✅ **Déjà vérifié, ne pas refaire** : la chasse aux divergences d'enums de la
  famille DISCOVERY est close (les 6 enums partagés sont alignés).
- ✅ **Déjà vérifié, ne pas refaire** : le chemin baseline du runner de
  migrations est validé contre un vrai Postgres (18/09).

## Prochaine étape logique

1. **Pages légales** (mentions légales, CGV, politique de confidentialité),
   scaffoldées avec des placeholders explicites à remplir par Yacine
   (dénomination, SIRET, adresse, hébergeur). C'est le dernier point de
   conformité qui bloque la mise en vente, et il est faisable sans aucune clé
   API. Y ajouter le lien vers la politique de confidentialité dans le pied de
   page des emails de prospection, à côté du lien de désinscription.
2. **Tests HTTP de bout en bout** — désormais possibles (vrai Postgres
   disponible). Monter l'app Nest complète avec supertest sur une base réelle,
   appels externes bouchonnés, et exercer inscription → lead → audit → message
   → envoi → **désinscription**. C'est le filet qui aurait attrapé DISCOVERY,
   et le seul moyen de vérifier que la route publique de désinscription répond
   vraiment au POST one-click de Gmail (le contournement du
   `forbidNonWhitelisted` global n'est aujourd'hui validé que par lecture du
   code, pas par un appel réel).
3. **Tests sur `billing` et `auth`** (928 lignes cumulées, zéro test) — le
   chemin de l'argent et la porte d'entrée, avant qu'un vrai paiement passe.
4. **Exposer la désinscription dans l'interface du client** : aujourd'hui un
   prospect désinscrit est invisible depuis la fiche lead et le pipeline.
   L'utilisateur ne l'apprendra qu'en voyant son envoi refusé. Un badge sur la
   fiche lead et un filtre dans la liste suffiraient.
5. **Vérifier si d'autres requêtes SQL brutes du produit n'ont jamais été
   exécutées** (reporté du 16/09). Commencer par les `.query(` bruts hors du
   reaper.
6. Refactorer le prompt Claude en bloc `system` stable pour rendre le cache de
   prompt possible, puis mesurer le coût réel sur une dizaine d'audits.
7. Faire construire le frontend par le CI (le typecheck est vert — c'est le
   moment de verrouiller, avant qu'il ne redérive).
8. Piste UI restante : la page Découverte ne montre rien de ce que le lead
   devient ensuite.
9. `next build` complet à valider sur une machine avec accès internet.
10. Mémo sans urgence : `apps/backend/.eslintrc.js` s'appuie sur des paquets
    ESLint hoistés déclarés uniquement en devDependencies du frontend.

## Ce qui attend Yacine (hors du périmètre des sessions autonomes)

Rien de ceci ne bloque le développement, mais tout bloque la mise en vente :
`SENDGRID_FROM_EMAIL` + **authentification du domaine (SPF/DKIM)** — désormais
d'autant plus utile que les en-têtes `List-Unsubscribe` sont en place, les deux
jouant sur la même réputation d'expéditeur —, `GOOGLE_PLACES_API_KEY`,
`PAGESPEED_API_KEY`, Stripe en mode live, les informations légales de la
société, et surtout **lancer le produit une fois de bout en bout avec de vraies
clés** (`scripts/essai-bout-en-bout.mjs` est là pour ça).

⚠️ **`pnpm migrate` à jouer sur la base de dev** : V30 crée une nouvelle table,
sans laquelle tout envoi échouera.
