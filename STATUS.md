# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-09-13

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Workflow cœur fonctionnel de bout en bout. Cette nuit a fermé le **dernier
reste** du motif « intention vs fait accompli » dans la file de workflows, celui
que la session du 11/09 avait identifié sans le traiter (priorité 2 de sa liste).

## Fait cette nuit

- **Démarrage sain.** `git status` propre, HEAD = `4bab747`, conforme à
  STATUS.md. Build et tests relancés avant de toucher au code : shared ✅,
  backend build ✅, **88/88 tests** ✅.

- **Trou de fiabilité fermé — les audits/messages abandonnés par la file.**
  `processItem` marque l'item de file DONE dès que le POST vers n8n répond 200,
  donc sur l'**intention** que n8n fasse le travail. Pour AUDIT et MESSAGE c'est
  tenable *tant que n8n rappelle* `/workflows/callback/{audit,message}`. Si n8n
  accepte le webhook **puis meurt** — crash du conteneur, exception non gérée
  dans le workflow, callback perdu, secret webhook invalide, redéploiement en
  plein vol — personne ne rappelle jamais, et comme l'item est déjà DONE il n'y
  a **ni retry** (le scheduler ne regarde que les PENDING) **ni `markFailed`**,
  donc pas de DEAD, donc aucune bascule en FAILED. L'audit reste `PENDING`
  **pour toujours**.

- **C'est plus grave que le « spinner éternel » anticipé le 11/09.**
  `AuditsService.runAudit` refuse de lancer un nouvel audit tant qu'il en existe
  un PENDING ou IN_PROGRESS pour le lead (double garde applicative + index
  unique `idx_audits_unique_active_per_lead`, migration V26). Un audit orphelin
  ne bloque donc pas seulement l'affichage : il **condamne définitivement le
  lead** — plus jamais auditable — et le message d'erreur renvoyé à
  l'utilisateur (« Un audit est déjà en attente pour ce lead ») lui décrit un
  état qui ne bougera plus. Aucun moyen de s'en sortir depuis l'UI.

- **`OrphanReaperService` (cron 5 min).** Plutôt qu'un reaper « n8n » comme
  envisagé le 11/09, l'invariant est formulé **sans référence au chemin
  d'exécution** : *aucun audit ni message ne peut rester dans un état non
  terminal alors qu'aucun job de file vivant (PENDING/PROCESSING) ne peut plus
  le faire avancer.* Au-delà du délai de grâce, la ligne passe en FAILED avec un
  `lastError` explicite et actionnable, et l'UI est prévenue sur le canal scopé
  par utilisateur — mêmes diffusions que le chemin d'échec du scheduler, pour
  que l'UI réagisse identiquement d'où que vienne l'échec. Commit `f73a99e`.

- **Bénéfice de cette formulation : deux cas voisins tombent gratuitement.**
  (1) l'enqueue qui échoue après la création de la ligne PENDING — les deux
  écritures ne sont **pas** dans la même transaction (`runAudit` committe
  l'audit, puis sauve l'item de file séparément) ; (2) l'item de file perdu en
  base. Ni l'un ni l'autre n'a de rapport avec n8n, et les deux produisaient
  exactement le même lead condamné.

- **Un callback tardif gagne toujours.** L'UPDATE est gardé par le statut non
  terminal (`AND status IN (PENDING, IN_PROGRESS)`), et `CallbackController`
  retrouve l'audit par son id quel que soit son statut : un callback qui arrive
  après le passage du reaper réécrit donc DONE par-dessus le FAILED. Le délai de
  grâce rend ce cas rare, la garde le rend inoffensif.

- **14 tests sur le reaper** (`orphan-reaper.service.spec.ts`, commit
  `de9493a`). Comme l'aiguillage du scheduler, ce code ne s'exécute **jamais en
  dev** par construction : `N8N_BASE_URL` pointe par défaut sur un localhost qui
  refuse la connexion, donc on retombe toujours sur le worker interne, qui écrit
  bien un état terminal. Sans test, sa première exécution réelle serait en
  production. Verrouillé : jamais de moisson d'une ligne encore rattrapable (job
  vivant, délai non écoulé), garde de statut anti-écrasement, diffusions temps
  réel scopées par utilisateur, statuts non terminaux uniquement, plafond de lot
  (200), lot entier traité, et **isolation des deux passes** (une erreur SQL sur
  les audits ne doit pas laisser les messages orphelins bloqués jusqu'au tick
  suivant).

- **Vérifié que les tests attrapent la régression** : `NOT EXISTS` retiré, garde
  de statut retirée, délai de grâce mis à 0 → **4 tests tombent**. Restauré,
  tout revert.

- **Bug attrapé par cette vérification, qui aurait rendu le reaper totalement
  inopérant en production.** `audits.status` et `workflow_queue.status` sont de
  vrais types ENUM Postgres (`audit_status`, `queue_status` — migrations
  V04/V05), et node-postgres envoie un tableau de chaînes : sans `::text`,
  Postgres cherche un opérateur `audit_status = text` qui n'existe pas et la
  requête **échoue à l'exécution**. Les tests unitaires ne l'auraient jamais vu
  (DataSource mocké) et le sandbox n'a pas d'instance PG — les deux requêtes ont
  donc été validées par un parseur Postgres réel (`pgsql-ast-parser`), faute de
  mieux. **C'est le point le plus fragile de la nuit : le SQL n'a jamais tourné
  contre une vraie base.** À confirmer au premier démarrage réel (voir
  prochaine étape 1).

- **Validation complète, réellement exécutée** : shared build ✅ · backend
  build ✅ / test ✅ **102/102** (88 avant) / lint ✅ · frontend lint ✅.
  `next build` du frontend toujours impossible dans ce sandbox (Google Fonts
  bloqué par le proxy) — inchangé, non lié au code.

## Décisions prises seul (mineures, réversibles)

- **Délai de grâce = 30 min, en constante du module plutôt qu'en config.**
  Pas de variable d'environnement : rien à régler pour l'utilisateur, et un
  réglage en plus est un réglage à mal régler. Large exprès — un audit
  PageSpeed + Claude prend 30–90 s, et pendant tout le backoff de la file
  (2, 4, 8 min) un job PENDING existe et protège la ligne de toute façon. Le
  délai ne coûte donc qu'à l'utilisateur d'un **vrai** orphelin, jamais un faux
  positif sur un job lent.
- **Audits moissonnés en PENDING *et* IN_PROGRESS, messages en PENDING seul.**
  IN_PROGRESS n'existe que côté audit (posé par `DirectProcessorService`) et
  correspond au worker mort en plein traitement — même symptôme, même remède.
- **Pas de `PipelineService.updateStatus` sur une ligne moissonnée.** Un audit
  raté ne fait pas reculer le pipeline ; cohérent avec le chemin d'échec
  existant du scheduler, qui ne touche pas non plus au pipeline.
- **Pas de diffusion temps réel pour les messages**, uniquement pour les audits
  — strictement aligné sur `WorkflowsScheduler.processItem`, qui ne diffuse rien
  non plus sur l'échec d'un message. Si l'UI des messages doit réagir en direct,
  c'est les deux chemins qu'il faut traiter ensemble, pas celui-ci seul.
- **SQL brut pour la détection** plutôt que query builder : la jointure porte
  sur `payload->>'<clé>'` (jsonb), inexprimable proprement en query builder, et
  le `NOT EXISTS` est le cœur de la détection — mieux vaut le lire en clair.
  L'UPDATE, lui, reste en query builder (paramétré, garde de statut lisible).

## Bloqué sur
Aucun blocage nécessitant une décision produit.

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

**Pas de Postgres dans ce sandbox** (`apt-get` sans réseau) : tout SQL brut
écrit ici est validé par parseur, jamais exécuté. Le registre npm, lui, est
joignable (`npm i pgsql-ast-parser` a fonctionné dans `/tmp`) — utile pour ce
genre de vérification.

## Prochaine étape logique

1. **Confirmer les deux requêtes du reaper contre une vraie base** au premier
   démarrage avec Postgres (`infra/docker-compose.yml`). C'est le seul point de
   la nuit qui n'a pas pu être exécuté pour de bon. Vérifier surtout que le
   `::text = ANY($1)` passe sur les colonnes ENUM et que le `NOT EXISTS` sur
   `payload->>'auditId'` renvoie bien vide quand un job PENDING existe.
2. **Nettoyer `WorkflowType.SEND`** (reporté du 11/09, inchangé) : jamais
   enqueué nulle part, aucun processeur direct (`processItem` logge « No direct
   processor » puis `markDone` — encore le même motif, sur un type mort). Soit
   on le câble vraiment, soit on le retire de l'enum, du mapping n8n et de
   `send-agent.json`. Trancher, ne pas laisser en l'état.
3. **`PipelineService.applyStatusChange` toujours sans test** (reporté deux fois
   maintenant, 11/09 et 13/09) : garde anti-régression sur transition
   automatique, no-op sur statut identique, annulation des relances sur statut
   terminal. C'est le filet sur lequel repose le correctif du 10/09 — le laisser
   nu une troisième nuit serait un mauvais arbitrage.
4. Le workflow cœur étant complet et désormais bien filetté, la priorité 3
   (polish UI/UX, perf, fiabilité) redevient légitime une fois 2 et 3 faits.
   Piste concrète issue de cette nuit : côté UI, un audit FAILED avec
   `lastError` doit offrir un **bouton « Relancer »** visible — le reaper rend
   le lead de nouveau auditable, encore faut-il que l'utilisateur le voie.
5. `next build` complet du frontend à valider sur une vraie machine/CI avec
   accès internet (Google Fonts) — seul point resté rouge, a priori spécifique
   au sandbox.
6. Mémo sans urgence : `apps/backend/.eslintrc.js` s'appuie sur des paquets
   ESLint hoistés déclarés uniquement en devDependencies du frontend —
   couplage implicite à expliciter si ça devient gênant.
