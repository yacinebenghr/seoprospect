# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-09-21

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Workflow cœur fonctionnel de bout en bout. Cette nuit a ouvert le premier étage
de tests HTTP du projet — et il a trouvé un bug bloquant dès sa première
exécution.

## Fait cette nuit

- **Démarrage sain.** HEAD = `f126945`, `git status` propre, conforme à
  STATUS.md. Build et tests relancés avant de toucher au code : shared ✅,
  backend build ✅, **224/224 tests** ✅. Aucune régression à corriger.

- **⚑ BUG BLOQUANT TROUVÉ ET CORRIGÉ — la désinscription en un clic de Gmail
  ne fonctionnait pas.** Commit `c95bd48`. C'est le résultat le plus important
  de la nuit, et il mérite d'être lu en entier.

  `UnsubscribeController` portait un `@UsePipes(new ValidationPipe({…}))` censé
  lever le `forbidNonWhitelisted` global pour le POST que Gmail émet de
  lui-même (RFC 8058, champ `List-Unsubscribe=One-Click`, qui n'est pas le
  nôtre). **Un pipe de route ne remplace pas le pipe global : les deux
  s'exécutent, le global en premier.** La surcharge ne levait donc rien, et le
  POST de Gmail repartait en `400 property List-Unsubscribe should not exist`.

  Ce que ça coûtait : la désinscription automatique échouait chez le plus gros
  fournisseur du marché, **en silence des deux côtés** — aucune erreur côté
  produit, aucun retour du destinataire, qui constate seulement que le bouton
  ne marche pas et clique sur « Spam ». La facture se paie en réputation
  d'expéditeur, donc sur la délivrabilité de **tous** les autres envois.

  Le code était correct en apparence, longuement commenté, et faux. Aucune
  relecture ne l'aurait attrapé. STATUS.md du 20/09 le signalait comme
  « validé uniquement par lecture du code » : c'était le bon soupçon, et il a
  fallu un vrai appel HTTP pour le confirmer.

  Correctif : `GlobalValidationPipe`, strict par défaut, tolérant sur les seuls
  DTOs portant `@TolereChampsInconnus()` — posé sur `UnsubscribeDto`. La
  décision se lit sur le **DTO** et non sur la route, parce qu'un pipe global
  n'a pas accès aux métadonnées du gestionnaire (c'est la cause même du bug).
  La tolérance couvre **tout** champ inconnu et pas le seul `List-Unsubscribe` :
  on ne maîtrise pas ce que chaque client mail poste. `whitelist` reste actif,
  les champs étrangers sont retirés avant d'atteindre le service.

- **⚑ Harnais de tests HTTP + 35 tests.** Commit `3d6051e`. `apps/backend/test/`,
  lancé par `pnpm --filter @seoprospect/backend test:e2e`.
  - Monte l'application **complète** via `configureApp` (extrait de `main.ts`),
    donc avec la configuration de production. C'est la propriété qui fait toute
    la valeur de l'ensemble : un test sur `AppModule` nu serait plus permissif
    que la vraie application, passerait au vert, et **n'aurait pas trouvé le
    bug ci-dessus**.
  - Base jetable par fichier de test, montée par les **vraies migrations** et
    non par le `synchronize` de TypeORM. Un schéma déduit des entités ne peut
    jamais révéler un écart entre une entité et sa migration — précisément la
    famille de bugs (DISCOVERY) qui a coûté le plus cher ici.
  - Clés des services externes vidées avant tout chargement de module. Un jeu
    de tests capable d'envoyer de vrais emails ou d'appeler l'API Claude aux
    frais du projet est un jeu de tests qu'on finit par ne plus oser lancer.
  - Tâches planifiées arrêtées : elles modifieraient la base pendant les
    assertions.
  - Couverture : inscription, connexion, `/auth/me`, changement et
    réinitialisation de mot de passe, non-divulgation des secrets sur le
    réseau, validation, index unique insensible à la casse ; désinscription
    publique complète, dont le **POST One-Click en form-urlencoded et en JSON**.

- **`src/database/sql-statements.ts` + tests.** Découpage d'un fichier SQL en
  instructions. Nécessaire parce que `psql` n'est pas forcément installé, et
  qu'on ne peut pas tout envoyer d'un bloc (`ALTER TYPE … ADD VALUE` en V27/V29
  ne supporte pas la transaction implicite d'une requête multi-instructions).
  Un `split(';')` naïf échoue sur le dollar-quoting de V01 **et** sur les
  apostrophes de nos commentaires français. Les tests contrôlent le découpeur
  sur les 30 migrations réelles, donc évoluent tout seuls.

- **`bcrypt` → `bcryptjs`, via un util dédié.** Commit `3837415`. C'était le
  verrou : `bcrypt` est un binding natif, il ne se charge pas en CI/sandbox,
  donc `AuthModule` ne se montait pas, donc aucun test HTTP n'était possible.
  `bcryptjs` est du JS pur, **même algorithme et même format** — compatibilité
  vérifiée **dans les deux sens** contre une implémentation C de bcrypt, et
  deux hachages natifs (`$2a$`, `$2b$`) sont figés en dur dans les tests pour
  la verrouiller. Aucune migration de données. Le coût en performance, seul
  argument pour le natif, n'en est plus un depuis bcryptjs 3 (~300 ms au
  coût 12).
  - `common/utils/password.util.ts` devient le point de passage unique : le
    facteur de coût était écrit **trois fois** dans `auth.service.ts`.
  - **Garde-fou sur la limite des 72 OCTETS de bcrypt, qui n'existait nulle
    part** : le produit acceptait donc des mots de passe silencieusement
    tronqués, et deux mots de passe partageant leurs 72 premiers octets
    ouvraient le même compte. `IsBcryptSafeLength` renvoie un 400 explicite sur
    les mots de passe **choisis** — jamais sur ceux **saisis pour se
    connecter**, sous peine de verrouiller dehors les comptes créés avant.
  - `verifyPassword` renvoie `false` au lieu de lever sur un `password_hash`
    vide ou corrompu : une 500 sur un compte précis est une information
    exploitable.

- **CI : deux jobs ajoutés.** Commit `dbfe125`. Tests HTTP sur un service
  PostgreSQL jetable (`CI: true` y est posé exprès — voir ci-dessous), et
  typage frontend + rendu des pages légales, deux garde-fous qui existaient
  mais ne tournaient nulle part. Nouveaux scripts `typecheck` et `verify:legal`
  côté frontend, utilisables en local.

- **`tsconfig.build.json`** sépare la compilation de production du périmètre
  typé/linté. Les `.spec.ts` atterrissaient jusqu'ici dans `dist/` ; le lint
  couvre désormais `test/`.

- **66 tests ajoutés** (224 → **290** unitaires) **+ 35 tests HTTP**.

- **Vérifiés contre 7 mutations**, chacune fait tomber au moins un test :
  `@TolereChampsInconnus()` retiré (3 échecs), pipe global non strict (2),
  `configureApp` non appelé par le harnais (9), `verifyPassword` acceptant tout
  (8 unitaires + 3 HTTP), découpage SQL naïf (12 unitaires + migrations en
  échec bruyant), plafond 72 octets porté à 1000 (3 + 1), comptage en
  caractères au lieu d'octets (1). Tout revert, tout vert après.

- **Contrôle inverse exécuté** : `CI=true` sans PostgreSQL fait bien **échouer**
  la campagne HTTP (et non l'ignorer), tandis que sans `CI` elle s'ignore avec
  un message explicite. Les deux vérifiés pour de bon.

- **Validation réellement exécutée sur l'arbre commité** (`git archive` puis
  réinstallation de zéro) : install `--frozen-lockfile` ✅ · shared build ✅ ·
  backend build ✅ / test ✅ **290/290** / lint ✅ 0 warning · **test:e2e ✅
  35/35** · frontend lint ✅ 0 warning · frontend `typecheck` ✅ 0 erreur ·
  `verify:legal` ✅ 12/12 · `pnpm test:migrate` ✅ 20/20.
  **Aucune migration cette nuit** — rien à jouer en base.

## Décisions prises seul (mineures, réversibles)

- **Tolérance portée sur le DTO (`@TolereChampsInconnus()`) plutôt que sur la
  route.** Un pipe global ne voit pas les métadonnées du gestionnaire — c'est
  la cause du bug corrigé. Il voit en revanche le type attendu du paramètre :
  la décision se lit donc là où se trouve déjà la description de ce qui est
  attendu.
- **Tolérance ouverte à tout champ inconnu**, et non au seul `List-Unsubscribe`.
  Déclarer les champs un par un reviendrait à parier sur une liste des clients
  mail qu'on ne tient pas.
- **`hashPasswordForTests` au coût 4.** Dix comptes créés dans un test HTTP =
  3 s de hachage pour ne rien vérifier d'utile. Le coût de production reste à 12.
- **Limitation de débit neutralisée dans le harnais**, en remplaçant
  `ThrottlerStorage`. L'inscription est plafonnée à 3/min : un jeu de tests
  créant plusieurs comptes dépendrait de l'horloge, donc serait instable.
  ⚠️ Les routes restent bien limitées en production.
- **Tests HTTP ignorés sans base en local, fatals en CI.** Un développeur sans
  Postgres doit lire une explication, pas une pile d'erreurs ; mais un jeu de
  tests qui s'ignore tout seul sur le serveur d'intégration est vert et
  aveugle, ce qui est pire que pas de test du tout.
- **`test/**/*` ajouté au `tsconfig.json`** (pour ESLint et le typage) et
  `tsconfig.build.json` créé pour la compilation. Corrige au passage que les
  `.spec.ts` finissaient dans `dist/`.

## Bloqué sur
Aucun blocage nécessitant une décision produit.

⚠️ **11 informations légales à renseigner par Yacine dans
`apps/frontend/lib/legal.ts`** (le script les liste) : dénomination sociale,
forme juridique, capital social, SIRET, numéro de TVA, RCS, adresse du siège,
directeur de la publication, nom / adresse / téléphone de l'hébergeur. Tant
qu'elles manquent, le bandeau s'affiche sur les trois pages — c'est voulu.

---

### Environnement de travail (procédures vérifiées)

**Tests HTTP** — la nouveauté de la nuit, et désormais le filet principal :
```
cd apps/backend && TEST_DATABASE_URL=<url> pnpm test:e2e
```
⚠️ Trois pièges rencontrés en les écrivant, tous **silencieux**, tous
documentés dans les fichiers concernés — les relire avant d'en ajouter :
1. **Jest construit l'arbre des tests AVANT les `beforeAll`.** Un drapeau
   renseigné dans un `beforeAll` fait choisir `it.skip` pour **toute** la
   campagne, sans le moindre message. D'où la sonde en `globalSetup`.
2. **`globalSetup` ne passe pas par `moduleNameMapper`** : aucun alias `@/`
   dans les fichiers qu'il charge (d'où `test/support/postgres.ts`).
3. **`overrideGuard(ThrottlerGuard)` et `overrideProvider(APP_GUARD)` sont tous
   deux sans effet** sur un garde déclaré en `APP_GUARD`, sans erreur : la
   campagne part en 429 à la troisième inscription. C'est le magasin
   (`ThrottlerStorage`) qu'il faut remplacer.

**Postgres réel dans le sandbox** :
```
mkdir -p /tmp/pgtry && cd /tmp/pgtry && npm init -y && npm i @embedded-postgres/linux-x64 pg
BIN=/tmp/pgtry/node_modules/@embedded-postgres/linux-x64/native/bin
$BIN/initdb -D /tmp/pgtry/data -U postgres -A trust
$BIN/pg_ctl -D /tmp/pgtry/data -o "-p 55432 -k /tmp/pgtry -h 127.0.0.1" -l /tmp/pgtry/pg.log start
```
⚠️ Le serveur **ne survit pas d'un appel bash à l'autre** : refaire le
`pg_ctl … start` (idempotent) en tête de chaque commande qui en a besoin.
⚠️ **Et attendre qu'il accepte les connexions** : la reprise après arrêt brutal
prend 1 à 3 s, un `sleep 1` ne suffit pas et les tests s'ignorent en silence.
`pg_isready` n'est **pas** dans le paquet ; boucler sur une connexion `pg` :
```
for i in $(seq 1 60); do node -e "const{Client}=require('/tmp/pgtry/node_modules/pg');
  new Client({connectionString:'postgresql://postgres@127.0.0.1:55432/postgres',
  connectionTimeoutMillis:1000}).connect().then(()=>process.exit(0)).catch(()=>process.exit(1))" \
  && break; sleep 0.5; done
```
💡 Le shim SQL non versionné de `/tmp/runmig.js` **n'est plus à réécrire** :
`src/database/sql-statements.ts` fait ce travail, il est versionné et testé.

**Typecheck frontend** (`next build` restant impossible ici faute d'accès à
Google Fonts) : `pnpm --filter @seoprospect/frontend typecheck`
**Rendu des pages légales** : `pnpm --filter @seoprospect/frontend verify:legal`
💡 La technique (transpile TS → stub `next/link` + `lucide-react` →
`react-dom/server`) reste le seul moyen de tester un rendu frontend ici.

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
⚠️ **Le lockfile se régénère dans `$BUILD`, pas dans le mount.** Après une
modification de `package.json` : recopier le `package.json` du mount vers
`$BUILD`, y lancer `pnpm install --no-frozen-lockfile`, puis ramener le
lockfile avec `cat $BUILD/pnpm-lock.yaml > <mount>/pnpm-lock.yaml` (`cp`
échoue, il tente un `unlink`). Un `rsync` mount→build **écrase** le lockfile
fraîchement généré : le ramener avant tout rsync.
⚠️ Piège de mutation testing (revérifié le 21/09, toujours vrai) : ne **jamais**
muter avec `if (false)` ni avec un `return` anticipé — TypeScript échoue sur le
code mort, le lot de tests **ne s'exécute pas**, et « 245 passed » au lieu de
« 290 » se lit comme un succès. Utiliser
`process.env['NEVER_SET_XZ'] === '1'` (faux à l'exécution, non repliable à la
compilation), ou muter une valeur plutôt qu'une condition.

## Constats de l'audit produit du 18/09 — état au 21/09

- ~~Aucun mécanisme de désinscription~~ — **FAIT le 19/09**.
- ~~Aucune page légale~~ — **FAIT le 20/09**. Reste 11 champs pour Yacine.
- ~~Aucun test au niveau HTTP~~ — **FAIT cette nuit** (35 tests, harnais
  réutilisable). Couvre `auth` et `unsubscribe` ; le reste des modules attend.
- ~~Le CI ne construit pas le frontend~~ — **partiellement traité** : le typage
  et le rendu des pages légales y tournent désormais. `next build` complet
  reste à valider sur une machine avec accès internet.
- **`billing` (572 lignes) et `auth` (356 lignes) ont toujours zéro test
  unitaire.** `auth` est maintenant couvert au niveau HTTP sur ses chemins
  principaux, ce qui réduit beaucoup le risque ; `billing` reste nu.
- **Aucune vérification d'email à l'inscription.** Premier point de
  conformité/qualité ouvert.
- **Ni cache de prompt ni Batch API** dans les appels Claude. L'appel est un
  simple message `user` sans bloc `system` : le cache n'est pas
  structurellement possible sans refactoring. Le coût réel n'a jamais été
  mesuré.
- **Aucune fonction de suppression de compte.**
- **`.env` : `SENDGRID_FROM_EMAIL` vide** → l'envoi d'email est désactivé en
  l'état. `PAGESPEED_API_KEY` vide, `GOOGLE_PLACES_API_KEY` absent, Stripe en
  `sk_test`.
- **`api.anthropic.com`, `googleapis.com` et SendGrid sont bloqués par le proxy
  du sandbox.** La clé de Yacine n'est donc ni validée ni invalidée ici.
- ~~`bcrypt` incompilable dans ce sandbox~~ — **RÉSOLU cette nuit** (bcryptjs).
  L'API HTTP démarre, `AuthModule` compris.
- **Nom du produit incohérent** : AuditFlow / SEOProspect selon les écrans.
- ✅ **Déjà vérifié, ne pas refaire** : la chasse aux divergences d'enums de la
  famille DISCOVERY est close (les 6 enums partagés sont alignés).
- ✅ **Déjà vérifié, ne pas refaire** : le chemin baseline du runner de
  migrations est validé contre un vrai Postgres (18/09).

## Prochaine étape logique

1. **Étendre les tests HTTP au workflow cœur** — le harnais est là, le coût
   marginal d'un fichier de plus est faible, et c'est là qu'est le produit :
   lead → audit → message → envoi, avec la garde de désinscription vérifiée
   **à l'envoi** (aujourd'hui seule la route publique est testée ; que
   `ProspectMailerService` refuse réellement une adresse désinscrite n'est
   prouvé qu'en unitaire). Prévoir de bouchonner l'appel Claude et PageSpeed :
   `test/support/env.ts` vide déjà les clés, il reste à vérifier que chaque
   service dégrade proprement plutôt que d'échouer.
2. **Tests sur `billing`** (572 lignes, zéro test) — le chemin de l'argent,
   avant qu'un vrai paiement passe. Le refactoring `frontendBaseUrl` du 20/09
   l'a touché sans aucun test pour l'attraper.
3. **Exposer la désinscription dans l'interface du client** : un prospect
   désinscrit est aujourd'hui invisible depuis la fiche lead et le pipeline.
   L'utilisateur ne l'apprend qu'en voyant son envoi refusé. Un badge sur la
   fiche et un filtre dans la liste suffiraient. Petit, fini, testable en une
   session — et désormais testable **au niveau HTTP**.
4. **Suppression de compte en libre-service.** La politique de confidentialité
   publiée annonce une suppression « sur demande » ; c'est honnête mais faible.
   Sa mise en œuvre devra préserver `outreach_recipients` — le registre des
   désinscriptions survit à tout.
5. **Vérification d'email à l'inscription** — première barrière anti-abus d'un
   outil d'envoi.
6. Refactorer le prompt Claude en bloc `system` stable pour rendre le cache de
   prompt possible, puis mesurer le coût réel sur une dizaine d'audits.
7. **Unifier le nom du produit** (AuditFlow / SEOProspect) — mécanique, sans
   risque, à caser dans une session creuse.
8. Vérifier si d'autres requêtes SQL brutes n'ont jamais été exécutées (reporté
   du 16/09). Commencer par les `.query(` bruts hors du reaper.
9. Piste UI restante : la page Découverte ne montre rien de ce que le lead
   devient ensuite.
10. `next build` complet à valider sur une machine avec accès internet.
11. Mémo sans urgence : `apps/backend/.eslintrc.js` s'appuie sur des paquets
    ESLint hoistés déclarés uniquement en devDependencies du frontend.

## Ce qui attend Yacine (hors du périmètre des sessions autonomes)

Rien de ceci ne bloque le développement, mais tout bloque la mise en vente :

1. ⚑ **Les 11 informations légales de `apps/frontend/lib/legal.ts`.** Cinq
   minutes, aucune compétence technique : ce sont les informations du Kbis,
   plus le nom / l'adresse / le téléphone de l'hébergeur. Le bandeau
   « document en cours de finalisation » disparaît tout seul une fois le
   fichier rempli.
2. **Relecture des CGV et de la politique de confidentialité par un juriste.**
3. `SENDGRID_FROM_EMAIL` + **authentification du domaine (SPF/DKIM)**, d'autant
   plus utile que les en-têtes `List-Unsubscribe` sont en place — et que la
   désinscription en un clic fonctionne enfin réellement, ce qui joue sur la
   même réputation d'expéditeur.
4. `GOOGLE_PLACES_API_KEY`, `PAGESPEED_API_KEY`, Stripe en mode live.
5. **Lancer le produit une fois de bout en bout avec de vraies clés**
   (`scripts/essai-bout-en-bout.mjs` est là pour ça).
