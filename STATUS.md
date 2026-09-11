# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-09-11

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Workflow cœur fonctionnel de bout en bout **sur le worker interne**. Cette nuit
a révélé que la brique « Relances automatisées » était en réalité **cassée à
100 % dès que n8n tourne** — corrigé avant toute autre chose (priorité 1).

## Fait cette nuit

- **Démarrage sain.** `git status` propre, HEAD = `51c3e7c`, conforme à
  STATUS.md. Build et tests de départ relancés avant de toucher au code :
  shared ✅, backend build ✅, 72/72 tests ✅.

- **Bug bloquant corrigé — les relances ne partent jamais quand n8n tourne.**
  Trouvé en suivant la piste n°2 laissée par la session du 10/09 (« chercher les
  autres endroits où le pipeline avance sur une intention plutôt que sur un fait
  accompli »). Le motif était bien là, mais un cran plus haut que prévu : pas
  dans le pipeline, dans **la file de workflows elle-même**.
  `WorkflowsScheduler.processItem` marquait l'item DONE dès que le POST vers n8n
  renvoyait 200 — sur l'**intention** que n8n fasse le travail, pas sur le fait
  qu'il l'ait fait. AUDIT et MESSAGE s'en sortent : leur workflow n8n rappelle
  `/workflows/callback/{audit,message}` et c'est ce callback qui écrit l'état
  terminal. **FOLLOWUP n'a aucun callback** — ni côté backend
  (`callback.controller` n'expose que audit/message/email-sent), ni côté n8n
  (`followup-agent.json` finissait sur un POST vers `/outreach/send` sans jamais
  rappeler le backend). Trois conséquences, toutes silencieuses :
  1. rien ne faisait passer la relance de `SCHEDULED` à `SENT`, donc
     `getDueFollowUps()` la retrouvait échue à **chaque tick de 15 min** ;
     `hasLiveQueueJob()` ne bloque que sur un job PENDING/PROCESSING et celui-ci
     était déjà DONE → **ré-enqueue indéfiniment, à vie** ;
  2. le job repartait vers n8n, qui POSTait `{leadId, messageId}` sur
     `/outreach/send` — l'endpoint de l'email **initial**, protégé par
     `JwtAuthGuard` (n8n n'envoie qu'un webhook secret → **401**) et de toute
     façon bloqué par la garde anti-doublon `alreadySent`. Le texte de relance
     calculé par le workflow n8n était purement et simplement jeté ;
  3. **aucune trace dans l'UI** : Centre de relances affichant « planifiée » à
     vie, pipeline immobile, zéro erreur. Le pilier « Relances automatisées » du
     produit ne faisait rien du tout.
  Le bug est resté invisible uniquement parce que `N8N_BASE_URL` vaut par défaut
  `http://localhost:5678` (cf. `configuration.ts`) : le POST échoue en
  ECONNREFUSED et on retombe sur le worker interne. **Le jour où n8n tourne pour
  de bon — il est dans `infra/docker-compose.yml` et `.env` le pointe — la
  bascule est silencieuse et totale.**
  Correction : `N8N_DELEGABLE_TYPES` (AUDIT, MESSAGE, SEND) commande
  l'aiguillage ; FOLLOWUP va droit au worker interne. `n8n.client` n'a plus de
  webhook déclaré pour FOLLOWUP (`Partial<Record<...>>`) et `dispatch()` refuse
  le type — défense en profondeur : même un futur appel direct échoue
  bruyamment. Commit `275c618`.

- **Décision de fond derrière le correctif.** Déléguer FOLLOWUP à n8n est
  structurellement mauvais, indépendamment des trois bugs ci-dessus :
  `DirectProcessorService.processFollowUp` est le **seul endroit du produit qui
  envoie un email à un prospect sans humain dans la boucle**, et il porte toutes
  les protections accumulées session après session (idempotence, réservation de
  quota sous verrou, vérification MX, refus d'un corps vide, SMTP perso de
  l'utilisateur, avancement du pipeline après envoi réussi seulement, DEAD →
  SKIPPED avec raison affichée). Le workflow n8n n'apportait **aucune
  orchestration** en échange — il ne faisait que rappeler le backend. Un envoi
  automatisé ne doit pas avoir deux implémentations dont une sans filet.

- **`followup-agent.json` neutralisé et documenté sur place** (workflow vidé,
  `active: false`, bloc `_deprecated` expliquant pourquoi il ne pouvait pas
  fonctionner et pourquoi ne pas le recréer). Il ne pouvait pas marcher ; le
  laisser tel quel en aurait fait un piège pour une session future qui se serait
  demandé pourquoi il n'est plus appelé. Conservé plutôt que supprimé : le
  montage de dev interdit `unlink` (voir plus bas).

- **L'aiguillage du scheduler est enfin couvert — 16 tests.** C'était la
  deuxième zone sans test signalée le 10/09, et la décision qu'elle porte est
  invisible en dev par construction (n8n ne répond jamais en local) : elle ne se
  manifeste qu'en production, au moment précis où un test ne peut plus rien
  rattraper. `workflows.scheduler.spec.ts` (12) verrouille : relance jamais
  dispatchée vers n8n même quand n8n répond parfaitement, item marqué DONE
  seulement **après** le traitement effectif (ordre d'appel vérifié), worker en
  échec → pas de DONE, AUDIT/MESSAGE toujours n8n-first puis bascule sur le
  worker s'il est injoignable, audit/message FAILED avec la vraie erreur plutôt
  qu'un spinner éternel, relance **non** SKIPPED tant que la file peut la
  retenter mais SKIPPED avec raison FR une fois DEAD, réservation
  PROCESSING + commit et rollback sans traitement si elle échoue.
  `n8n.client.spec.ts` (4) verrouille le refus de FOLLOWUP sans émettre de
  requête + les trois webhooks délégables. Commit `7342610`.

- **Vérification que les tests attrapent vraiment la régression** : ancien
  comportement réintroduit à la main (`N8N_DELEGABLE_TYPES` contourné + webhook
  FOLLOWUP remis) → **5 tests tombent**. Restauré ensuite, tout revert.

- **Validation complète, réellement exécutée** : shared build ✅ · backend
  build ✅ / test ✅ **88/88** (72 avant) / lint ✅ · frontend lint ✅.
  `next build` du frontend toujours impossible dans ce sandbox (Google Fonts
  bloqué par le proxy) — inchangé, non lié au code.

## Décisions prises seul (mineures, réversibles)

- **`WorkflowType.SEND` laissé dans `N8N_DELEGABLE_TYPES`** bien qu'il ne soit
  **jamais enqueué nulle part** (vérifié : aucun `WorkflowType.SEND` hors de
  l'enum et du mapping). Le retirer aurait mélangé un nettoyage de code mort
  avec un correctif de bug. À traiter séparément — voir prochaine étape 3.
- **Workflow n8n neutralisé plutôt que son webhook laissé en place côté n8n.**
  Alternative écartée : écrire un vrai callback `/workflows/callback/follow-up`
  + corriger le workflow. Rejetée parce qu'elle ne referme pas le trou tant que
  l'utilisateur n'a pas ré-importé le JSON dans son instance n8n — et surtout
  parce qu'elle recrée une deuxième implémentation de l'envoi automatisé sans
  les garde-fous du worker.
- **Mock `node-fetch` avec `{ __esModule: true, default: ... }`** dans
  `n8n.client.spec.ts` : l'import est un export par défaut sous
  `esModuleInterop`, une factory renvoyant un `jest.fn()` nu résout sur
  `undefined` (constaté, corrigé).

## Bloqué sur
Aucun blocage nécessitant une décision produit.

**Point d'attention infra (connu, contourné).** Le mount FUSE Windows→Linux de
ce sandbox interdit `unlink`, ce qui casse git (`index.lock`, `HEAD.lock`,
`tmp_obj_*`), `pnpm install`, et **toute suppression de fichier** (`rm` →
`Operation not permitted` : c'est pourquoi `followup-agent.json` est neutralisé
et non supprimé). Contournements en place :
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

1. `git status` avant tout — réflexe à garder.
2. **Finir le motif « intention vs fait accompli » dans la file : le cas
   AUDIT/MESSAGE dispatché à n8n qui ne rappelle jamais.** C'est le dernier
   reste du bug de cette nuit. Si n8n accepte le webhook puis meurt (crash,
   erreur dans le workflow, callback perdu), l'item de file est déjà DONE : plus
   aucun retry, et l'audit reste `PENDING` **pour toujours** → spinner éternel
   dans l'UI, sans erreur ni rattrapage. Moins grave que les relances (un
   spinner, pas un pilier produit mort) mais exactement la même cause racine.
   Piste : un cron « reaper » qui passe en FAILED les audits/messages PENDING
   depuis plus de N minutes sans callback, avec un `lastError` explicite —
   symétrique de `onModuleInit` qui récupère déjà les items PROCESSING bloqués.
3. **Nettoyer `WorkflowType.SEND`** : jamais enqueué, aucun processeur direct
   (`processItem` logge « No direct processor » puis `markDone` — encore le même
   motif). Soit on le câble vraiment, soit on le retire de l'enum, du mapping
   n8n et de `send-agent.json`. Trancher, ne pas laisser en l'état.
4. Zone du workflow cœur encore sans test : `PipelineService.applyStatusChange`
   (garde anti-régression sur transition automatique, no-op même statut,
   annulation des relances sur statut terminal). C'est le filet sur lequel
   repose le correctif du 10/09 — reporté cette nuit au profit du bug bloquant.
5. `next build` complet du frontend à valider sur une vraie machine/CI avec
   accès internet (Google Fonts) — seul point resté rouge, a priori spécifique
   au sandbox.
6. Mémo sans urgence : `apps/backend/.eslintrc.js` s'appuie sur des paquets
   ESLint hoistés déclarés uniquement en devDependencies du frontend —
   couplage implicite à expliciter si ça devient gênant.
