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

## Prochaine étape logique

1. **Appliquer V28 et V29 sur la base de dev réelle** (`pnpm migrate` avec
   `infra/docker-compose.yml`). Toujours pas fait : c'est le premier contact
   du runner à registre (2b7c8e8) avec une base ayant un historique. Le chemin
   baseline doit marquer V01→V27 puis n'exécuter que V28 et V29.
2. **Chercher les autres divergences de la même famille que DISCOVERY**, c'est
   la piste la plus rentable ouverte cette nuit. Le patron : une valeur que le
   frontend envoie et que le backend n'accepte pas, jamais exercée par un
   test. Commencer par les autres enums dupliqués entre `shared` et
   `entities/enums.ts` (PipelineStatus, FollowUpType, DeliveryStatus, Tone,
   WorkflowType) — le test de cohérence de cette nuit est directement
   généralisable à chacun d'eux.
3. **Vérifier si d'autres requêtes SQL brutes du produit n'ont jamais été
   exécutées** (reporté du 16/09, toujours valable et peu coûteux maintenant).
   Commencer par les `.query(` bruts hors du reaper.
4. Piste UI restante, moins urgente : la page Découverte ne montre rien de ce
   que le lead devient ensuite. Maintenant que l'ajout fonctionne, ce chemin
   va enfin être emprunté — il mérite un regard.
5. `next build` complet à valider sur une vraie machine/CI avec accès internet
   (Google Fonts). Le typecheck est vert, il ne devrait rester que les polices.
6. Mémo sans urgence : `apps/backend/.eslintrc.js` s'appuie sur des paquets
   ESLint hoistés déclarés uniquement en devDependencies du frontend —
   couplage implicite à expliciter si ça devient gênant.
