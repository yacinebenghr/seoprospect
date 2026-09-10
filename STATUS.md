# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-09-10

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Workflow cœur fonctionnel de bout en bout. Phase "amélioration de l'existant"
(priorité 3), avec cette nuit un bug de justesse trouvé dans la brique
"Pipeline commercial" et corrigé avant tout ajout.

## Fait cette nuit

- **Démarrage sain.** `git status` propre, HEAD = `601fd55`, conforme à
  STATUS.md (le réflexe hérité de la nuit du 09/09 a été appliqué). Build et
  tests de départ relancés avant de toucher au code : shared ✅, backend build
  ✅, 37/37 tests ✅.

- **Bug produit corrigé — le pipeline mentait sur les relances.** Trouvé en
  écrivant les tests de `processFollowUp`. `FollowupsService.processFollowUp`
  faisait passer le lead en `FOLLOWUP_1`/`FOLLOWUP_2` **juste après avoir mis
  le job en file**, donc avant tout envoi. Or le worker qui consomme ce job
  (`DirectProcessorService.processFollowUp`) a **six sorties où aucun email ne
  part** : lead sans email de contact, message lié absent ou supprimé, domaine
  sans enregistrement MX, corps de relance vide, quota journalier atteint
  (relance simplement différée au tick suivant), échec SMTP/SendGrid retenté
  puis abandonné. Dans chacun de ces cas la carte Kanban était déjà passée en
  colonne « Relance 1 » / « Relance 2 » avec un événement de pipeline
  enregistré : le commercial lisait un prospect comme relancé alors qu'il
  n'avait rien reçu, sans aucun signal de rattrapage — il ne le rappelle pas,
  et le lead meurt dans une colonne qui ment. Même classe de bug que les faux
  audits marqués DONE (`e4ccaa2`).
  Correction : l'avancement se fait maintenant **dans le worker, après l'envoi
  réussi et le passage de la relance en SENT** — exactement comme l'email
  initial, qui appelait déjà `updateStatus` après `markSent`
  (`outreach.service.ts`). L'asymétrie entre les deux chemins était la cause
  racine. Si `updateStatus` échoue, la file retente le job et la garde
  d'idempotence (`status !== SCHEDULED`) ressort sans réenvoyer : le pire cas
  est un lead resté en colonne « Envoyé », jamais un double email au prospect.
  La table `FollowUpType → PipelineStatusEntity` est extraite dans un module
  pur partagé (`follow-up-pipeline-status.ts`) pour que les deux côtés ne
  divergent plus comme l'avait fait la logique de quota en août.
  `FollowupsService` n'a plus besoin de `PipelineService` du tout (injection et
  import de `PipelineModule` retirés). Commit `0701960`.

- **`processFollowUp` est enfin couvert — 35 tests.** C'était le dernier chemin
  du workflow cœur sans aucun test, alors que c'est le **seul endroit du
  produit qui envoie un email à un prospect sans humain dans la boucle**
  (worker J+3/J+7/J+14) et que quatre sessions y ont empilé des correctifs
  (quota concurrent 29-30/08, SMTP perso ignoré, corps vide, délivrabilité).
  Une régression y reste invisible jusqu'à ce que le prospect reçoive un email
  en double, un email vide, ou que le quota du plan soit dépassé — trois
  incidents non rattrapables. Les tests verrouillent les décisions prises
  **avant** l'appel réseau, là où vivent ces correctifs : idempotence (relance
  non SCHEDULED jamais renvoyée), données manquantes et échec MX → SKIPPED avec
  la raison FR affichée dans l'UI, délivrabilité vérifiée avant toute
  réservation de quota, corps sélectionné par type + sujet préfixé « Re: »,
  corps vide/blanc jamais envoyé, **quota atteint → reste SCHEDULED et jamais
  SKIPPED** (SKIPPED est terminal et condamnerait une relance qu'une remise à
  zéro quotidienne aurait fait partir), échec d'envoi → réservation FAILED
  (slot de quota libéré) + transport SMTP fermé + job rejouable, et
  non-avancement du pipeline sur les six sorties. Commit `e490caa`.

- **Validation complète, réellement exécutée** : shared build ✅ · backend
  build ✅ / test ✅ **72/72** / lint ✅ · frontend lint ✅. `next build` du
  frontend toujours impossible dans ce sandbox (Google Fonts bloqué par le
  proxy) — inchangé, non lié au code.

- **Vérifié côté front** : la page Centre de relances traite déjà `send-now`
  comme asynchrone (elle retire la carte du cache et attend une resynchro
  naturelle, sans supposer que le pipeline a bougé). Aucun changement front
  nécessaire ; le broadcast temps réel du pipeline est simplement devenu exact.

## Décisions prises seul (mineures, réversibles)

- **`FINAL` reste sur la colonne `FOLLOWUP_2`** (comportement conservé tel
  quel). Le Kanban n'a pas de colonne « relance finale » et avancer le lead
  plus loin le rapprocherait visuellement de `REPLIED` sans qu'il ait répondu.
  Documenté dans le module partagé plutôt qu'en commentaire de bout de ligne.
- **Libellés FR des événements de pipeline** (« Relance 1 envoyée », etc.)
  ajoutés dans la même table — l'historique du lead n'en avait aucun sur les
  relances, contrairement à l'audit et au message.
- **Retrait de `PipelineModule` de `FollowupsModule`** plutôt que le laisser
  « au cas où » : une dépendance inutilisée finit par masquer un cycle réel.
  Trivialement réversible.
- **Mocks du quota non typés sur la signature réelle** dans le nouveau spec :
  ces méthodes prennent un `EntityManager` que ces tests n'instancient pas
  (elles ont leur propre spec). Ce qui est testé ici, c'est *quand*
  `processFollowUp` les appelle, pas leur typage.

## Bloqué sur
Aucun blocage nécessitant une décision produit.

**Point d'attention infra (connu, contourné).** Le mount FUSE Windows→Linux de
ce sandbox interdit `unlink`, ce qui casse git (`index.lock`, `HEAD.lock`,
`tmp_obj_*`) et `pnpm install`. Contournements en place :
```
# 1. Avant CHAQUE commande git qui écrit (add, commit) : renommer les *.lock
node -e 'const fs=require("fs"),p=require("path");const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=p.join(d,e.name);if(e.isDirectory())walk(f);else if(e.name.endsWith(".lock")){try{fs.renameSync(f,f+".stale-"+Date.now());}catch{}}}};walk(".git")'
git add <fichiers>   # puis re-renommer les locks, puis :
git -c core.fsync=none commit -F <fichier-message>

# 2. Build/test/lint : hors du mount
BUILD=$HOME/build   # PAS /tmp/build : ce chemin appartient à une session
                    # précédente et n'est ni supprimable ni lisible (piège
                    # rencontré cette nuit, 2 minutes perdues)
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

1. `git status` avant tout — réflexe à garder (c'est ce qui avait cassé le
   build le 09/09).
2. **Chercher les autres endroits où le pipeline avance sur une intention
   plutôt que sur un fait accompli.** Le bug corrigé cette nuit est un motif,
   pas un cas isolé : `AUDIT_READY` et `MESSAGE_READY` sont posés par le
   worker après succès (a priori sains), mais l'enchaînement
   `messages.service` → file → `direct-processor` mérite la même lecture
   « que voit l'utilisateur si ce job ne s'exécute jamais ? ». Piste la plus
   rentable pour la fiabilité perçue.
3. Zones du workflow cœur encore sans test : `WorkflowsScheduler` (backoff,
   passage en DEAD, `hasLiveQueueJob`) et `PipelineService.applyStatusChange`
   (garde anti-régression sur transition automatique, annulation des relances
   sur statut terminal) — cette dernière est désormais le filet sur lequel
   repose le correctif de cette nuit, elle mérite d'être testée directement.
4. `next build` complet du frontend à valider sur une vraie machine/CI avec
   accès internet (Google Fonts) — seul point resté rouge, a priori spécifique
   au sandbox.
5. Mémo sans urgence : `apps/backend/.eslintrc.js` s'appuie sur des paquets
   ESLint hoistés déclarés uniquement en devDependencies du frontend —
   couplage implicite à expliciter si ça devient gênant.
