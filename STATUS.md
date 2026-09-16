# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-09-16

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Workflow cœur fonctionnel de bout en bout. Cette nuit a corrigé un **bug
bloquant d'infrastructure** découvert au démarrage, puis vidé les points 2 et 3
de la liste « prochaine étape » du 13/09 — et, grâce à un vrai Postgres enfin
disponible dans le sandbox, également fermé le point 1.

## Fait cette nuit

- **Démarrage sain.** `git status` propre, HEAD = `4a23881`, conforme à
  STATUS.md. Build et tests relancés avant de toucher au code : shared ✅,
  backend build ✅, **102/102 tests** ✅.

- **⚑ BUG BLOQUANT — aucune migration n'était applicable à une base existante.**
  `infra/scripts/migrate.sh` faisait `for f in V*.sql; do psql -f "$f"; done` :
  il **rejouait tous les fichiers à chaque exécution**. Or 22 des 27 migrations
  ne sont pas idempotentes (`CREATE TYPE`/`CREATE TABLE`/`CREATE UNIQUE INDEX`
  sans `IF NOT EXISTS`) : sur une base déjà initialisée, la boucle mourait dès
  V02 (`type "plan_type" already exists`) et `ON_ERROR_STOP=1` arrêtait tout.
  Le seul chemin qui fonctionnait était de repartir d'une base vide —
  acceptable en dev tant qu'on jette le volume Docker, **impossible en
  production dès qu'il y a des données**. Chaque migration écrite depuis (V22 à
  V27, dont le verrou de quota de la facturation) était donc en pratique
  inapplicable ailleurs que sur une base neuve, sans que rien ne le signale.
  Commit `2b7c8e8`.

- **Correctif : registre `schema_migrations`.** Chaque fichier est exécuté au
  plus une fois et enregistré **après** succès. Les fichiers déjà appliqués
  étant sautés, leur non-idempotence devient sans conséquence — il n'a pas
  fallu réécrire 22 migrations historiques. Les bases créées par l'ancien
  script (schéma présent, registre absent) sont détectées et leurs migrations
  jusqu'à `BASELINE_VERSION = V27` marquées appliquées sans être rejouées.
  Pas de `--single-transaction`, comme avant : V27 utilise une valeur d'enum
  dans le même fichier que son `ALTER TYPE ... ADD VALUE`, ce que Postgres
  interdit au sein d'une transaction.

- **20 tests du runner** (`infra/scripts/migrate.test.sh`, `pnpm test:migrate`)
  avec un bouchon `psql` : base vierge, second run à vide, baseline, absence de
  baseline si le registre est peuplé, échec non enregistré puis reprise exacte,
  ordre numérique (V9 < V10), versions dupliquées et noms de fichier invalides
  rejetés. **Vérifié qu'ils attrapent la régression : 11 tombent contre
  l'ancien runner.**

- **🎉 Un vrai Postgres est disponible dans ce sandbox.** `apt-get` n'a pas de
  réseau, mais le registre npm si — et `@embedded-postgres/linux-x64` embarque
  les binaires Postgres (18.4) dans le paquet. Cela lève la limite documentée
  depuis des semaines (« tout SQL brut écrit ici est validé par parseur, jamais
  exécuté »). Mode d'emploi en fin de fichier.

- **Point 1 du 13/09 fermé : le SQL du reaper tourne pour de bon.** Les deux
  requêtes de `OrphanReaperService` ont été exécutées contre une vraie base,
  sur un jeu de données couvrant les cinq cas : orphelin sans job → moissonné ;
  audit protégé par un job `PENDING` → épargné ; job `DONE` (donc mort) →
  moissonné ; audit récent (délai de grâce) → épargné ; statut terminal →
  épargné. La garde de statut de l'`UPDATE` affecte 1 ligne puis 0. **Le
  `NOT EXISTS` sur `payload->>'auditId'` et les alias de colonnes se comportent
  exactement comme les tests unitaires le supposaient.**

- **Mais le commentaire qui justifiait les `::text` était faux** (commit
  `4221a5a`). Il affirmait que les casts étaient « obligatoires » et que la
  requête « échoue à l'exécution » sans eux. Vérifié : **les deux formes
  passent** — Postgres résout seul le paramètre non typé en `audit_status[]`.
  Les casts sont conservés (ils rendent explicite la comparaison à des chaînes
  venant du TS) mais ne sont **pas** load-bearing, et le commentaire dit
  désormais la vérité, pour que personne ne les recopie ailleurs « pour éviter
  une erreur » qui n'existe pas. C'est le rappel que cette nuit n'a pas cessé
  de donner : un raisonnement non exécuté n'est pas une vérification.

- **Point 2 du 13/09 fermé : `WorkflowType.SEND` retiré** (commit `14d4bee`).
  SEND n'a jamais été enqueué par personne
  (`WorkflowsService.enqueue` n'est appelé qu'avec AUDIT, MESSAGE, FOLLOWUP) :
  il n'existait que dans l'enum, le mapping de webhooks et `N8N_DELEGABLE_TYPES`.
  Laissé en l'état, un job SEND aurait été marqué DONE après un simple log
  « No direct processor » — encore un échec silencieux. Le workflow n8n associé
  envoyait l'email **directement via l'API SendGrid**, court-circuitant
  `OutreachService.sendEmail` : ni réservation de quota (V27), ni vérification
  MX, ni SMTP personnalisé de l'utilisateur (V19), ni garde anti-doublon (V22),
  ni avancement du pipeline — et avec une clé SendGrid globale, donc tous les
  utilisateurs émettant depuis le même expéditeur. Même verdict que FOLLOWUP le
  11/09 : **un envoi d'email ne doit pas avoir deux implémentations dont une
  sans filet.**

- **Migration V28** retire la valeur de l'enum Postgres (recréation du type :
  Postgres n'a pas de `DROP VALUE`), avec garde-fou qui abandonne bruyamment si
  une ligne l'utilise encore. `idx_workflow_queue_unique_live_followup` (V24)
  est supprimé/recréé **autour** du changement de type, dans la même
  transaction — son prédicat porte une constante typée avec l'OID de l'ancien
  enum, et compter sur la reconstruction implicite d'`ALTER COLUMN` aurait été
  un pari. Chaîne V01→V28 appliquée pour de bon : enum réduit à
  `AUDIT,MESSAGE,FOLLOWUP`, aucun type orphelin, index recréé avec le prédicat
  lié au nouveau type, V28 rejouable sans effet (le garde-fou `IF NOT EXISTS`
  sort proprement).

- **Nouveau test de garde d'exhaustivité** : tout `WorkflowType` doit être
  classé explicitement délégable ou non. Un type ajouté sans chemin de webhook
  ne se manifestera plus au premier dispatch en production.

- **Point 3 du 13/09 fermé : 22 tests sur `PipelineService.applyStatusChange`**
  (commit `d9e5794`), reporté deux fois. C'est le point de passage unique de
  TOUT changement de statut — carte déplacée à la main comme transition posée
  par un worker — et il portait trois garde-fous nus : le no-op sur statut
  identique (sinon des événements fantômes « NEW → NEW » dans la timeline), la
  non-régression automatique (correctif du 10/09 : une relance en file
  ramenait un lead de REPLIED à FOLLOWUP_2), et l'annulation des relances
  SCHEDULED sur statut terminal, en best-effort. Les tests passent par les deux
  **portes d'entrée publiques** (`updateStatus`, `updateStatusByUser`) : c'est
  le chemin de production qui est exercé, pas la méthode privée isolée.
  **Vérifié que les tests attrapent les régressions : chacune des 6 mutations**
  (no-op retiré, garde retirée, garde étendue aux humains, annulation rendue
  bloquante, filtre `SCHEDULED` retiré, canal temps réel rendu global) **fait
  tomber au moins un test ; tout revert.**

- **Validation complète, réellement exécutée** : shared build ✅ · backend
  build ✅ / test ✅ **124/124** (102 avant) / lint ✅ · frontend lint ✅ ·
  `pnpm test:migrate` ✅ 20/20 · chaîne de migrations V01→V28 appliquée contre
  un vrai Postgres ✅ (base vierge, second run à vide, chemin baseline).
  `next build` du frontend toujours impossible dans ce sandbox (Google Fonts
  bloqué par le proxy) — inchangé, non lié au code.

## Décisions prises seul (mineures, réversibles)

- **`BASELINE_VERSION = V27`, figée en dur dans migrate.sh.** V27 est la
  dernière migration de l'ère pré-registre. Ne jamais l'incrémenter : une
  migration postérieure doit s'appliquer pour de bon partout. Le marquage en
  masse est sûr parce que l'ancien script s'arrêtait au premier échec — une
  base pré-registre a donc soit tout appliqué, soit échoué bruyamment à
  l'époque ; pas d'état intermédiaire silencieux.
- **Détection d'une base pré-registre = `to_regclass('public.users')`.** La
  première table métier créée (V02), donc le marqueur le plus ancien et le plus
  stable. Un registre non vide suffit ensuite à désactiver la baseline.
- **Pas de `--single-transaction` par fichier** (cf. V27, ci-dessus). La ligne
  de registre n'est écrite qu'après succès : un échec en cours de fichier non
  idempotent demande une reprise manuelle, que le message d'erreur explicite.
- **`send-agent.json` vidé et marqué RETIRÉ plutôt que supprimé**, exactement
  comme `followup-agent.json` le 11/09 — le montage de dev interdit `unlink`.
  Le fichier documente pourquoi il ne faut pas le recâbler.
- **Les `::text` du reaper sont conservés** bien que non nécessaires : les
  retirer est une optimisation (retour de l'index sur `status`) que je ne peux
  pas valider sur la version de production (PG 16 ; le sandbox est en 18.4), et
  le cron tourne toutes les 5 min sur des volumes par lead. Commentaire
  corrigé, code inchangé.
- **`migrate.sh` accepte `MIGRATIONS_DIR` / `PSQL` / `BASELINE_VERSION` par
  variable d'environnement**, uniquement pour permettre aux tests de rejouer le
  runner sur des fixtures. Valeurs par défaut inchangées en usage normal.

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
`pg_ctl ... start` (idempotent) en tête de chaque commande qui en a besoin.
⚠️ Le paquet ne fournit **pas** `psql` (seulement initdb/pg_ctl/postgres). Un
shim `psql` en Node sur le driver `pg` a été écrit pour cette session
(`/tmp/pgtry/psql`, non versionné, perdu entre sessions) ; il doit **découper
les instructions sur les `;` de premier niveau** en respectant le
dollar-quoting (`$$ ... $$`) et **ne pas jeter une instruction précédée d'un
commentaire** — les deux pièges m'ont coûté deux faux échecs de migration.
Sinon, le driver `pg` direct suffit pour exécuter une requête ponctuelle.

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
`dist` fraîchement construit et le backend échoue sur une fausse erreur de type
(`KanbanBoard.truncated`) qui n'existe pas dans le code source. Et toujours
reconstruire `shared` avant le backend.
Effet de bord accepté : des fichiers `.git/**/*.stale-*` s'accumulent (non
supprimables, invisibles de git, inoffensifs).

## Prochaine étape logique

1. **Appliquer V28 sur la base de dev réelle** au prochain démarrage avec
   `infra/docker-compose.yml` (`pnpm migrate`). Le chemin baseline devrait
   marquer V01→V27 puis n'exécuter que V28 ; vérifier ce comportement en vrai,
   c'est le premier contact du nouveau runner avec une base ayant un historique.
2. **Les trois points reportés du 13/09 sont clos.** La priorité 3 (polish
   UI/UX, perf, fiabilité) est désormais pleinement légitime. Piste concrète,
   toujours pas faite et maintenant la plus mûre : **côté UI, un audit FAILED
   avec `lastError` doit offrir un bouton « Relancer » visible.** Le reaper rend
   le lead de nouveau auditable depuis le 13/09 — encore faut-il que
   l'utilisateur le voie, sinon le correctif ne se traduit par rien pour lui.
3. **Vérifier si d'autres requêtes SQL brutes du produit n'ont jamais été
   exécutées.** Maintenant qu'un vrai Postgres est accessible, c'est peu coûteux
   et le commentaire faux du reaper suggère que le raisonnement sur ce qui
   « échouerait à l'exécution » n'est pas fiable. Commencer par les `.query(`
   bruts hors du reaper.
4. `next build` complet du frontend à valider sur une vraie machine/CI avec
   accès internet (Google Fonts) — seul point resté rouge, a priori spécifique
   au sandbox.
5. Mémo sans urgence : `apps/backend/.eslintrc.js` s'appuie sur des paquets
   ESLint hoistés déclarés uniquement en devDependencies du frontend —
   couplage implicite à expliciter si ça devient gênant.
