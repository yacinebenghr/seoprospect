# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-08-30

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Le workflow cœur est fonctionnel de bout en bout depuis plusieurs sessions.
Le travail actuel est en phase "amélioration de l'existant" (priorité 3 du
prompt de session) : fiabilité, sécurité, cohérence UI/UX — pas de nouvelle
brique manquante identifiée dans le flux principal.

## Fait cette nuit
- **Démarrage** : locks git orphelins (`index.lock`, `HEAD.lock`) retrouvés
  au tout début de session malgré un `git status`/`diff` propre la veille —
  déplacés via `fs.renameSync` (même contournement que le 29/08). Confirmé
  cette nuit que ce n'est PAS un incident isolé : **git recrée un
  `index.lock` à CHAQUE commande** sur ce mount FUSE et échoue à le
  supprimer lui-même en fin d'exécution (`unable to unlink ... Operation not
  permitted`) — mais la commande aboutit quand même (exit 0, résultat
  correct). Il faut donc déplacer le lock orphelin avant *chaque* commande
  git qui écrit (add/commit), pas seulement au démarrage de session — voir
  le motif isolé cette nuit dans les prochaines sessions si le souci
  persiste.
- **P1 — Faille de quota résiduelle sur les relances automatiques** (suite
  directe du point laissé en suspens le 29/08) : `DirectProcessorService
  .processFollowUp` (worker des relances J+3/J+7/J+14) vérifiait le quota
  journalier via un simple `SELECT` non verrouillé, sans compter les
  réservations `PENDING` fraîches — contrairement à `OutreachService
  .sendEmail` (envoi initial), corrigé la veille avec un verrou advisory +
  réservation. Un envoi manuel et une relance automatique concurrents pour
  le même utilisateur pouvaient donc encore, dans une fenêtre étroite,
  dépasser collectivement le quota (principal levier de monétisation).
  Corrigé en extrayant la logique de verrouillage/comptage/réservation de
  `OutreachService` dans un service partagé (`EmailQuotaReservationService`,
  nouveau module `outreach/email-quota-reservation.service.ts`) réutilisé
  par les deux appelants — même clé de verrou advisory par utilisateur, donc
  les deux chemins d'envoi se sérialisent désormais correctement l'un contre
  l'autre. `processFollowUp` réserve maintenant une ligne `PENDING` avant
  d'envoyer et la fait évoluer vers `SENT`/`FAILED` après coup, exactement
  comme l'envoi initial (même transition, même fenêtre de grâce de 2 min).
  Au passage : fusion des deux `findOne(User)` redondants (`sender` et
  `user`) en un seul. Fichiers : `outreach/email-quota-reservation.service.ts`
  (nouveau), `outreach/outreach.service.ts`, `outreach/outreach.module.ts`,
  `workflows/direct-processor.service.ts`, `workflows/workflows.module.ts`.
- **Tests** : premier fichier de tests unitaires du projet (`apps/backend`
  n'en avait aucun jusqu'ici malgré une config Jest/ts-jest déjà en place) —
  `email-quota-reservation.service.spec.ts`, 6 cas couvrant la réservation
  (PENDING jamais SENT directement, type nul vs relance), la traduction
  d'une violation de contrainte unique (23505) en erreur lisible, le
  rethrow des autres erreurs, et `markSent`/`markFailed`. **Non exécuté** —
  voir "Bloqué sur" / point d'attention infra ci-dessous, ce fichier n'a
  jamais tourné dans ce sandbox.

## Décisions prises seul (mineures, réversibles)
- Découpage `EmailQuotaReservationService` en primitives séparées
  (`acquireLock` / `countTodayEmails` / `insertReservation` / `markSent` /
  `markFailed`) plutôt qu'une méthode "tout-en-un" — les deux appelants ont
  des besoins différents entre le comptage et l'insertion (le check
  anti-doublon de l'email initial n'a pas d'équivalent pour les relances) et
  doivent pouvoir intercaler leur propre logique à l'intérieur de la même
  transaction verrouillée. Raison : éviter qu'un futur 3ᵉ appelant soit
  tenté de dupliquer la logique faute d'un point d'extension assez fin.
- `WorkflowsModule` importe désormais `OutreachModule` (pour
  `EmailQuotaReservationService`) plutôt que de dupliquer le provider ou de
  créer un `SharedModule` générique — vérifié l'absence de cycle
  (`OutreachModule`/`LeadsModule`/`PipelineModule` n'importent jamais
  `WorkflowsModule`, direct ou transitif).
- Cas résiduel dans `processFollowUp` : si `lead.userId` ne pointe vers
  aucun utilisateur existant (incohérence de données, normalement
  impossible vu la FK), aucune réservation de quota n'est créée et l'ancien
  comportement (création directe de la ligne `SENT` après envoi) est
  conservé plutôt que de bloquer l'envoi — ce cas n'a pas de notion de
  quota à appliquer de toute façon.

## Bloqué sur
Aucun blocage nécessitant une décision produit ce soir.

**Point d'attention infra (persistant, signalé de nouveau — voir aussi
ci-dessus)** : `pnpm install` du monorepo reste impraticable dans ce
sandbox — testé cette nuit avec un `pnpm` installé proprement en global
(`npm install -g pnpm --prefix ~/.npm-global`, ça fonctionne) et un
`--store-dir` hors du mount FUSE : l'installation progresse (pas d'échec
immédiat comme les sessions précédentes) mais est si lente qu'elle
n'aboutit jamais dans la fenêtre de 3 minutes max par appel outil de ce
sandbox, et rien ne persiste d'un appel à l'autre (chaque appel bash relance
un conteneur isolé neuf — un `pnpm install` lancé en arrière-plan avec
`nohup`/`disown` est tué avec le conteneur). `tsc --noEmit`/`pnpm build`
complets donc toujours inexécutables. Contournement utilisé cette nuit,
plus poussé que les sessions précédentes : `npm install -g typescript` puis
`tsc --noEmit --ignoreConfig` fichier par fichier (⚠️ le `tsc` global
disponible ainsi est en réalité une version 7.x plus récente que celle du
projet — `--moduleResolution node` y est supprimé, utiliser `bundler` à la
place) → confirme l'absence d'erreurs de **syntaxe** (TS1xxx) sur tous les
fichiers touchés. Les erreurs `TS2307` (imports non résolus, attendu vu
l'absence de node_modules) et `TS7006`/`TS18046` (implicite `any` en
cascade sur les callbacks de `manager.transaction`/`Brackets`, uniquement
dus aux imports non résolus) ont été comparées ligne à ligne avec le même
check lancé sur l'ancien code déjà commité (`git show 51e0a7c:...`) pour
confirmer qu'il s'agit du même bruit préexistant, pas de nouvelles erreurs
— mais ça ne remplace pas un vrai `tsc`/`jest` complet. Relecture manuelle
attentive du diff en compensation (champs d'entité vérifiés un par un
contre `outreach-email.entity.ts`/`enums.ts`).

## Prochaine étape logique
- Faire tourner `pnpm install` + `pnpm test` + `pnpm build` sur une vraie
  machine dev dès que possible pour valider ce qui n'a pu être vérifié que
  manuellement cette nuit (le nouveau fichier de test en particulier).
- Vérifier en conditions réelles (compte de test, envoi manuel + relance
  automatique concurrents pour le même utilisateur) que le nouveau
  mécanisme de réservation ferme bien la fenêtre de course sur
  `processFollowUp`.
- `GET /followups` (onglet Historique) toujours sans limite — même famille
  de risque que le Kanban avant son plafond de 1000 (30/07). Étudié ce soir
  mais **volontairement pas touché** : contrairement au Kanban (1 seul
  consommateur frontend), `getFollowUps` est appelé depuis au moins 5 pages/
  composants frontend différents avec des combinaisons de filtres
  (`due`/`status`/`leadId`) différentes — un simple `take(N)` sans
  changement d'ordre de tri renverrait les entrées les PLUS ANCIENNES pour
  l'onglet Historique (l'ordre par défaut est `scheduledAt ASC`), l'inverse
  de ce qui est utile. Corriger correctement demande d'abord de relire les
  5 call-sites frontend pour distinguer les usages "à venir" (déjà bornés
  naturellement) de l'usage "historique" (le seul réellement à risque), sans
  pouvoir faire tourner l'app pour vérifier — pas un correctif à faire à la
  légère sans build fonctionnel. Jamais observé en pratique à ce jour.
