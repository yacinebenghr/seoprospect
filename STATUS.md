# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-09-18

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Workflow cœur fonctionnel de bout en bout — mais cette nuit a découvert que
**l'une de ses portes d'entrée était morte depuis toujours** (la page
Découverte, voir ci-dessous). La case reste cochée : l'ajout manuel, l'import
CSV et l'API fonctionnaient. C'est un rappel que « coché » signifie « un
chemin marche », pas « tous les chemins marchent ».

## Fait cette nuit

- **Démarrage sain.** `git status` propre, HEAD = `631c438`, conforme à
  STATUS.md. Build et tests relancés avant de toucher au code : shared ✅,
  backend build ✅, **124/124 tests** ✅.

- **⚑ BUG BLOQUANT — la page Découverte n'a JAMAIS pu ajouter un lead.**
  Commit `a85d611`. Ses trois points d'ajout (recherche, scan, Google Places)
  postent `source: 'DISCOVERY'` vers POST /leads. Cette valeur n'existait ni
  dans l'enum Postgres `lead_source` (V03 : MANUAL, CSV_IMPORT, EXTENSION,
  API), ni dans `LeadSourceEntity` qui pilote `@IsEnum` sur
  `CreateLeadDto.source`. Avec le ValidationPipe global en `whitelist +
  forbidNonWhitelisted`, **chaque appel était rejeté en 400 avant d'atteindre
  le service**. Côté utilisateur : un toast d'erreur générique, rien de plus.
  Vérifié pour de vrai contre un Postgres réel que même en franchissant la
  validation, l'INSERT échouait en `22P02 invalid input value for enum`.
  C'est la première brique du workflow cœur, par le chemin précisément censé
  faire gagner du temps — et aucun test, build ou log ne le signalait.

- **Correctif : migration V29** (`ALTER TYPE lead_source ADD VALUE IF NOT
  EXISTS 'DISCOVERY'`), plutôt que faire envoyer MANUAL au front. Un prospect
  trouvé par l'outil n'est pas une saisie manuelle : une fois la ligne écrite
  en MANUAL, plus rien ne distingue les deux — ni pour filtrer, ni pour
  mesurer ce que la Découverte rapporte. V29 **exécutée contre un vrai
  Postgres** : rejet 22P02 avant, application OK, INSERT 'DISCOVERY' accepté
  après, fichier rejouable sans effet. Pas de réécriture de table
  (contrairement à la recréation de type de V28), donc pas de verrou long.

- **10 tests de cohérence de LeadSource** (`lead-source.consistency.spec.ts`).
  Le type existait en trois exemplaires indépendants que rien ne liait : enum
  Postgres, `LeadSourceEntity`, `LeadSource` partagé. Le test lit les valeurs
  de l'enum **directement dans les fichiers de migration** (CREATE TYPE puis
  ALTER … ADD VALUE, dans l'ordre des versions) et exige que les trois
  coïncident, plus la validation du DTO sur chaque valeur. **Vérifié qu'ils
  attrapent la régression : retirer V29 ou vider un enum les fait tomber.**

- **Deux autres bugs silencieux, trouvés en typant le frontend.**
  `next.config.mjs` **n'ignore pas** les erreurs TypeScript : `next build`
  échouait donc sur 4 erreurs déjà présentes à HEAD. Ce n'était pas « le
  sandbox » — la limite Google Fonts documentée les masquait.
  1. `message.createdAt` (commit `361e0bb`) : ce champ n'existe pas sur
     `Message` (l'entité n'a qu'un `@CreateDateColumn` nommé `generatedAt`).
     La condition `{message.createdAt && …}` était constamment fausse : la
     date « Générés le … » **n'a jamais été affichée**.
  2. Les libellés de source de la fiche lead étaient un objet littéral anonyme
     aux clés inventées (`DISCOVERY` avant V29, `CSV` au lieu de `CSV_IMPORT`) :
     un lead importé par CSV affichait la chaîne brute « CSV_IMPORT », masqué
     par le `?? lead.source`. Retypé `Record<LeadSource, string>` — une valeur
     d'enum oubliée est désormais une erreur de compilation.
  **Typecheck frontend désormais à 0 erreur** (4 avant).

- **Bouton « Relancer l'audit » sur la carte d'audit échoué** (commit
  `f06a36b`) — le point 2 de la nuit du 16/09. Le reaper (13/09) rend un lead
  de nouveau auditable après un échec, mais la fiche lead n'en montrait rien :
  un « L'audit a échoué » générique renvoyant vers un autre bouton, sans
  jamais donner la cause. Or la cause (site injoignable, domaine expiré, quota
  PageSpeed…) décide si relancer a une chance d'aboutir : la masquer oblige à
  retenter à l'aveugle **en consommant le quota journalier à chaque essai**.
  Désormais : `lastError` affiché (comme le fait déjà « Dernier message »),
  bouton de relance directement sur la carte, désactivé tant qu'un audit
  tourne, et lancement factorisé en un point unique partagé par les deux
  boutons au lieu de deux copies.

- **12 tests sur `AuditsService.runAudit`**, qui n'en avait aucun — dont la
  **prémisse exacte du nouveau bouton** : un audit FAILED ne bloque PAS une
  nouvelle tentative (l'index de V26 est partiel sur PENDING/IN_PROGRESS).
  Élargir un jour une de ces gardes à FAILED transformerait le bouton en
  impasse totale, sur le seul chemin permettant de sortir d'un échec. Sont
  aussi couverts le quota journalier et son verrou advisory — **l'ordre
  verrou-puis-comptage est asserté**, pas seulement la présence du verrou —,
  les gardes PENDING/IN_PROGRESS et la traduction du 23505 de V26.
  **Vérifié que les tests attrapent les régressions : 7 mutations, chacune
  fait tomber au moins un test ; tout revert.**

- **Un faux filet corrigé en cours de route.** La première version du faux
  `EntityManager` ne modélisait pas la forme tableau de `where` (le OU de
  TypeORM) : en élargissant la garde PENDING à FAILED via un tableau, le test
  de relance restait **vert sur du code cassé** — c'est un autre test qui
  tombait. Le mock modélise désormais les deux formes. Une mutation attrapée
  par le mauvais test n'est pas une mutation attrapée.

- **Validation complète, réellement exécutée** : shared build ✅ · backend
  build ✅ / test ✅ **146/146** (124 avant) / lint ✅ · frontend lint ✅ ·
  **frontend `tsc --noEmit` ✅ 0 erreur (4 avant)** · `pnpm test:migrate` ✅
  20/20 · V29 appliquée contre un vrai Postgres ✅.

## Décisions prises seul (mineures, réversibles)

- **DISCOVERY ajouté à l'enum plutôt que remplacé par MANUAL côté front.**
  Raison ci-dessus : MANUAL détruit l'information de façon irréversible. Le
  coût est une migration triviale et idempotente.
- **`SOURCE_LABELS` laissé local à la fiche lead** (pas extrait dans shared) :
  c'est le seul écran qui affiche un libellé de source aujourd'hui. À extraire
  le jour où un deuxième en a besoin, pas avant.
- **Libellé « Extension » pour `EXTENSION`** — aucune autre occurrence dans le
  produit ne fixait de terme ; choisi le plus littéral.
- **Le bouton d'action principal passe de « Lancer un audit SEO » à
  « Relancer l'audit SEO » après un échec** : deux boutons portant des
  libellés différents pour la même action à l'écran prêteraient à confusion.
- **Mocks des specs typés `jest.Mock` nu** plutôt que
  `jest.Mocked<Pick<Repository<…>>>` : les signatures surchargées de TypeORM
  (3 à 5 par méthode) ne se laissent pas satisfaire par un mock simple, et
  c'est le service qui est sous test, pas le mock.

## Bloqué sur
Aucun blocage nécessitant une décision produit.

**Postgres réel dans le sandbox — la limite est levée.** Ne plus se contenter
d'un parseur pour valider du SQL :
```
mkdir -p /tmp/pgtry && cd /tmp/pgtry && npm init -y && npm i @embedded-postgres/linux-x64 pg
BIN=/tmp/pgtry/node_modules/@embedded-postgres/linux-x64/native/bin
$BIN/initdb -D /tmp/pgtry/data -U postgres -A trust
$BIN/pg_ctl -D /tmp/pgtry/data -o "-p 55432 -k /tmp/pgtry -h 127.0.0.1" -l /tmp/pgtry/pg.log start
```
⚠️ **Le serveur ne survit pas d'un appel bash à l'autre** : refaire le
`pg_ctl … start` (idempotent) en tête de chaque commande qui en a besoin.
⚠️ Le paquet ne fournit **pas** `psql` (seulement initdb/pg_ctl/postgres).
Pour une migration isolée, le driver `pg` direct suffit largement (c'est ce
qui a servi cette nuit pour V29). Pour rejouer la chaîne complète via
`migrate.sh`, il faut un shim `psql` en Node qui **découpe les instructions
sur les `;` de premier niveau** en respectant le dollar-quoting (`$$ … $$`) et
**ne jette pas une instruction précédée d'un commentaire** — non versionné,
donc à réécrire.

**Typecheck frontend : le vrai garde-fou, à ne pas laisser repartir à la
dérive.** `next build` reste impossible ici (Google Fonts bloqué par le
proxy), mais ce n'est **pas** une excuse pour ne rien vérifier — les 4 erreurs
de cette nuit dormaient derrière cette excuse. Commande :
```
cd $BUILD/apps/frontend && node $BUILD/node_modules/.pnpm/typescript@5.7.2/node_modules/typescript/bin/tsc --noEmit
```
(`npx tsc` ne marche pas : typescript n'est pas dans le PATH du workspace.)

**Point d'attention infra (connu, contourné).** Le mount FUSE Windows→Linux de
ce sandbox interdit `unlink`, ce qui casse git (`index.lock`, `HEAD.lock`,
`tmp_obj_*`), `pnpm install`, et **toute suppression de fichier** (`rm` →
`Operation not permitted`). Contournements en place :
```
# 1. Avant CHAQUE commande git qui écrit (add, commit) : renommer les *.lock
node -e 'const fs=require("fs"),p=require("path");const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=p.join(d,e.name);if(e.isDirectory())walk(f);else if(e.name.endsWith(".lock")){try{fs.renameSync(f,f+".stale-"+Date.now());}catch{}}}};walk(".git")'
git add <fichiers>   # puis re-renommer les locks, puis :
git -c core.fsync=none commit -F <fichier-message>
# (le message de commit doit être dans un fichier HORS du mount, ex. $HOME/msgs/)

# 2. Build/test/lint : hors du mount
BUILD=$HOME/build   # PAS /tmp/build : ce chemin appartient à une session
                    # précédente et n'est ni supprimable ni lisible.
rsync -a --exclude node_modules --exclude .git --exclude .turbo \
      --exclude '_tmp_*' --exclude dist --exclude .next ./ $BUILD/
cd $BUILD && CI=true corepack pnpm install --frozen-lockfile \
      --store-dir=$HOME/pnpm-store --ignore-scripts
corepack pnpm --filter @seoprospect/shared build   # TOUJOURS en premier
corepack pnpm --filter @seoprospect/backend build  # / test / lint
```
⚠️ **`--exclude dist` est indispensable** : `packages/shared/dist` présent dans
le workspace est gitignoré et périmé ; sans l'exclure, le rsync écrase le
`dist` fraîchement construit et le backend échoue sur une fausse erreur de
type qui n'existe pas dans le code source. Et toujours reconstruire `shared`
avant le backend.
Effet de bord accepté : des fichiers `.git/**/*.stale-*` s'accumulent (non
supprimables, invisibles de git, inoffensifs).

## Audit produit du 18/09 (demandé par Yacine — constats à NE PAS redécouvrir)

Revue de l'état du produit du point de vue « peut-on facturer ? », vérifiée
dans le code et non d'après les docs du projet. Ce qui en ressort :

- **Aucun mécanisme de désinscription nulle part** (0 occurrence dans tout le
  code). Pour un produit de prospection à froid, c'est à la fois un risque
  réglementaire et un tueur de délivrabilité : sans lien de désinscription ni
  en-tête `List-Unsubscribe`, les envois des clients partent en spam et
  brûlent leur domaine. **C'est le bloqueur n°1 avant toute facturation.**
- **Aucune page légale** (mentions légales, CGV, confidentialité).
- **Aucune vérification d'email à l'inscription.**
- **Aucun test au niveau HTTP** — les 146 tests sont tous sous le contrôleur.
  C'est l'explication structurelle du bug DISCOVERY : rien ne poste jamais sur
  une route, donc un DTO qui refuse une charge utile valide du front est
  invisible. `billing` (572 lignes) et `auth` (356 lignes) ont zéro test.
- **Le CI ne construit pas le frontend** (lint + test seulement) — d'où les 4
  erreurs de typage restées à HEAD.
- **Ni cache de prompt ni Batch API** dans les appels Claude, contrairement à
  ce que l'économie unitaire annoncée suppose. L'appel est un simple message
  `user` sans bloc `system` : le cache n'est même pas structurellement
  possible sans refactoring. Le coût réel n'a jamais été mesuré.
- **`.env` : `SENDGRID_FROM_EMAIL` est vide**, or `MailerService.isConfigured()`
  exige la clé ET l'expéditeur → **l'envoi d'email est désactivé en l'état**.
  `PAGESPEED_API_KEY` vide, `GOOGLE_PLACES_API_KEY` absent, Stripe en `sk_test`.
- **Rien n'indique que le produit ait jamais tourné de bout en bout.** C'est le
  risque de fond : chaque nuit ajoute du code jamais exécuté.

✅ **Déjà vérifié, ne pas refaire** : la chasse aux autres divergences de la
famille DISCOVERY est **close**. Les 6 enums partagés (AuditStatus, LeadSource,
PipelineStatus, Tone, MessageStatus, TriggeredBy) sont alignés avec le backend,
et `source: 'DISCOVERY'` était le **seul** littéral majuscule envoyé à l'API
depuis le front. Le risque était ponctuel, pas systémique.

## Première exécution réelle du produit (18/09) — résultats

Tentative de faire tourner le produit pour de vrai dans le sandbox. Ce qui a
marché, et ce qui a buté :

✅ **Chaîne V01→V29 appliquée pour de bon**, avec le vrai `migrate.sh`, contre
un Postgres réel (shim `psql` sur le driver `pg`, cf. « Bloqué sur »).
✅ **Le chemin baseline est validé en conditions réelles** — le point n°1 en
attente depuis le 16/09 est CLOS. Protocole : une base pré-registre a été
simulée (V01→V27 appliquées sans registre), puis le runner a correctement
marqué V01→V27 en baseline, exécuté uniquement V28 et V29, abouti à 29 lignes
de registre, `DISCOVERY` présent, `SEND` absent — et le second run saute les
29 fichiers. Le runner à registre est sûr sur une base ayant un historique.
✅ **Le contexte Nest démarre** et TypeORM mappe les 14 entités sur le schéma
réel — sans `AuthModule` (voir ci-dessous). `DirectProcessorService` a
réellement tourné : récupération de la page du prospect, nettoyage du HTML.
✅ **Le contenu de page est tronqué à 3 000 caractères** avant l'envoi à
Claude (`direct-processor.service.ts:148`) : le coût par audit est borné et ne
dépend pas du poids de la page. Bon point pour l'économie unitaire.

❌ **`bcrypt` est incompilable dans ce sandbox → l'API HTTP ne démarre pas.**
Le `--ignore-scripts` imposé par le mount FUSE empêche la compilation du module
natif, et `npm rebuild --build-from-source` échoue car node-gyp doit
télécharger les en-têtes Node depuis nodejs.org, bloqué par le proxy. **Toute
session future qui veut lancer l'API se heurtera à ça** : passer par un
contexte Nest applicatif sans `AuthModule` (`NestFactory.createApplicationContext`)
est le contournement qui fonctionne — voir `apps/backend/run-audit.js` (non
versionné, à réécrire).
❌ **`api.anthropic.com` est bloqué par le proxy du sandbox.** Vérifié
soigneusement pour ne pas accuser la clé à tort : la clé du `.env` ET une clé
volontairement invalide renvoient le MÊME 401 en `text/plain`, sans en-tête
`request-id` ni en-tête Anthropic — une vraie erreur d'authentification de
l'API renvoie du JSON. **La clé de Yacine n'est donc ni validée ni invalidée
ici.** Conséquence : la sortie IA reste invisible, c'est le trou n°1 du projet.
❌ PageSpeed (`googleapis.com`) et SendGrid bloqués eux aussi. Seuls
`github.com` et `anthropic.com` sont joignables.

**Deux pièges réseau résolus, à réutiliser** : `fetch()` de Node n'honore pas
`HTTP(S)_PROXY` (il faut un `ProxyAgent` undici avec un token Basic construit
depuis les identifiants de l'URL), et le proxy fait du MITM TLS (il faut
`NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt`). Sans les deux, tout
appel sortant échoue en « fetch failed » trompeur.

**Livré pour Yacine** : `scripts/essai-bout-en-bout.mjs`, qui exerce le vrai
parcours HTTP (inscription → lead → audit → message) contre un backend qui
tourne et affiche la sortie brute de Claude. Aucun envoi d'email. C'est ce qui
transforme « une demi-journée de mise en route » en une commande.
Au passage, `scripts/test-claude-key.mjs` cherchait le `.env` dans
`apps/backend/` où il n'existe pas : il n'a donc **jamais** pu trouver la clé
et s'arrêtait toujours sur « aucune clé trouvée ». Corrigé (racine d'abord).

## Prochaine étape logique

1. **⚑ DÉCISION DE YACINE (18/09) : désinscription + conformité.** C'est la
   priorité explicite de la prochaine session, avant tout le reste de cette
   liste. Périmètre, entièrement faisable sans aucune clé API :
   - token de désinscription par destinataire, lien en pied de chaque email
     (initial ET relances) et en-tête `List-Unsubscribe` ;
   - page publique de désinscription (pas d'authentification, un seul clic) ;
   - **blocage effectif** : une adresse désinscrite ne doit plus jamais
     recevoir ni envoi initial ni relance — la garde doit vivre dans
     `OutreachService.sendEmail`, point de passage unique des envois, pas dans
     l'appelant ; et les relances SCHEDULED existantes doivent être annulées ;
   - migration dédiée + tests sur la garde (zone critique : une seule fuite
     et c'est la conformité du client qui tombe) ;
   - puis pages légales scaffoldées avec placeholders à remplir par Yacine
     (dénomination, SIRET, adresse, hébergeur).
2. ~~Valider le chemin baseline du runner de migrations~~ — **FAIT le 18/09**
   contre un vrai Postgres (voir la section ci-dessus). Reste à l'appliquer
   sur la base de dev de Yacine (`pnpm migrate`), mais le comportement du
   runner n'est plus une inconnue.
3. **Tests HTTP de bout en bout** — désormais possibles : un vrai Postgres est
   disponible dans le sandbox (voir « Bloqué sur »). Monter l'app Nest
   complète avec supertest sur une base réelle et exercer inscription →
   connexion → lead → audit → message, appels externes bouchonnés. C'est le
   filet qui aurait attrapé DISCOVERY.
4. **Tests sur `billing` et `auth`** (928 lignes cumulées, zéro test) — le
   chemin de l'argent et la porte d'entrée, avant qu'un vrai paiement passe.
5. **Vérifier si d'autres requêtes SQL brutes du produit n'ont jamais été
   exécutées** (reporté du 16/09, toujours valable et peu coûteux maintenant).
   Commencer par les `.query(` bruts hors du reaper.
6. Refactorer le prompt Claude en bloc `system` stable pour rendre le cache de
   prompt possible, puis mesurer le coût réel sur une dizaine d'audits.
7. Faire construire le frontend par le CI (le typecheck est vert aujourd'hui —
   c'est le moment de verrouiller, avant qu'il ne redérive).
8. Piste UI restante, moins urgente : la page Découverte ne montre rien de ce
   que le lead devient ensuite. Maintenant que l'ajout fonctionne, ce chemin
   va enfin être emprunté — il mérite un regard.
9. `next build` complet à valider sur une vraie machine/CI avec accès internet
   (Google Fonts). Le typecheck est vert, il ne devrait rester que les polices.
10. Mémo sans urgence : `apps/backend/.eslintrc.js` s'appuie sur des paquets
    ESLint hoistés déclarés uniquement en devDependencies du frontend —
    couplage implicite à expliciter si ça devient gênant.

## Ce qui attend Yacine (hors du périmètre des sessions autonomes)

Rien de ceci ne bloque le développement, mais tout bloque la mise en vente :
`SENDGRID_FROM_EMAIL` + authentification du domaine (SPF/DKIM),
`GOOGLE_PLACES_API_KEY`, `PAGESPEED_API_KEY`, Stripe en mode live, les
informations légales de la société — et surtout **lancer le produit une fois
de bout en bout avec de vraies clés**.
