# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-09-09

## État du workflow cœur
- [x] Ajout d'un lead
- [x] Audit SEO automatique (IA)
- [x] Génération du message de prospection
- [x] Envoi
- [x] Relances automatisées
- [x] Pipeline commercial

Workflow cœur fonctionnel de bout en bout depuis plusieurs sessions. Travail
actuel en phase "amélioration de l'existant" (priorité 3), avec cette nuit un
retour en priorité 1 (voir ci-dessous).

## Fait cette nuit

- **Priorité 1 — le repo ne compilait pas.** Au démarrage, l'arbre de travail
  contenait un refactor **non commité et inachevé** dont STATUS.md ne parlait
  pas (session précédente visiblement interrompue avant le commit) :
  `claude-output.parser.ts` créé, `direct-processor.service.ts` modifié pour
  l'utiliser — **mais l'import des fonctions du parser n'avait jamais été
  ajouté**, donc `nest build` échouait. Conformément à la règle "le repo est
  la source de vérité", le travail a été terminé plutôt qu'annulé : le fond
  était juste et utile.

- **Ce que ce refactor corrige (bug produit réel).** `direct-processor`
  faisait confiance au JSON de Claude tel quel (`parsed.seoScore as number`).
  Une réponse hors schéma produisait un audit **marqué DONE avec un score de
  0, aucune issue et aucun résumé** — un faux audit silencieux, visible dans
  l'app *et dans le rapport public partagé au prospect*, alors que la file
  (`WorkflowQueue`) sait parfaitement retenter un job en échec. Désormais :
  - extraction JSON tolérante (fences markdown, texte parasite avant/après) ;
  - score borné 0..100 et arrondi → plus de violation de la contrainte
    `CHECK seo_score BETWEEN 0 AND 100` après avoir déjà payé l'appel Claude ;
  - enums `issues`/`quickWins` ramenés aux unions de `@seoprospect/shared`
    (le front les suppose strictes), listes bornées à 25 entrées en JSONB ;
  - un PageSpeed à 0 n'est plus pris pour une mesure (c'est une API en
    échec) : le score reste `null` au lieu d'annoncer 0/100 au prospect ;
  - une réponse inexploitable lève `InvalidClaudeOutputError` → le scheduler
    marque l'audit/message FAILED avec la raison réelle et la file retente
    avec backoff exponentiel (max 3 tentatives, puis DEAD) ;
  - le premier email d'une séquence ne peut plus être vide (c'est celui qui
    part chez le prospect) ; les relances vides restent tolérées,
    `processFollowUp` sait déjà les sauter.
  Module pur (aucune dépendance Nest/TypeORM), donc testable sans base.
  Commit `e4ccaa2`.

- **Bug trouvé dans la foulée — troncature des réponses Claude.** Les deux
  appels partageaient `max_tokens: 2000` **sans jamais vérifier
  `stop_reason`**. Un audit complet en français (issues + quickWins +
  salesAngle + summary) dépasse régulièrement ce plafond : la réponse était
  coupée en plein JSON. Avant le durcissement ci-dessus, cela passait
  inaperçu (audit vide marqué DONE) ; après, cela serait remonté comme une
  vague "réponse IA illisible" masquant la vraie cause. Corrigé :
  - budgets séparés par type d'appel (audit 4000, message 3000) ;
  - `stop_reason === 'max_tokens'` lève `ClaudeResponseTruncatedError`,
    visible telle quelle dans `lastError` côté UI ;
  - `retryTokenBudget()` **double le budget à chaque tentative** (plafond dur
    8000) : sans cela un job tronqué serait retenté à l'identique jusqu'à
    épuisement, soit 3 appels Claude payés pour 3 échecs certains.
  Note coût : `max_tokens` est un plafond, pas un forfait — la facturation
  porte sur les tokens réellement produits. Relever le plafond ne change rien
  au coût des réponses normales ; c'est le plafond trop bas qui coûtait cher,
  en faisant payer des appels dont le résultat était jeté. Commit `e237016`.

- **Tests** : 31 tests unitaires ajoutés sur `claude-output.parser`
  (extraction JSON, bornage/typage du score, enums, listes, réponses
  inexploitables, séquence de prospection, budget de retry). Total backend :
  **37/37 verts**.

- **Validation complète, réellement exécutée cette nuit** (procédure
  `/tmp/build` de la session du 01/09, qui refonctionne telle quelle) :
  `@seoprospect/shared` build ✅ · backend build ✅ / test ✅ 37/37 / lint ✅
  · frontend lint ✅. `next build` du frontend toujours impossible dans ce
  sandbox (Google Fonts bloqué par le proxy) — inchangé, non lié au code.

## Décisions prises seul (mineures, réversibles)

- **Terminer le refactor non commité plutôt que le jeter.** Il corrigeait un
  vrai bug produit et laissait le repo cassé en l'état ; l'annuler aurait
  réintroduit les faux audits. Réversible : les deux commits sont atomiques.
- **Budgets 4000 / 3000 tokens et plafond dur à 8000.** Ordres de grandeur
  choisis sur la taille attendue des réponses (audit français complet ≈
  1500–2500 tokens, séquence de 4 emails ≈ 1000–1400), avec de la marge.
  Aucun coût supplémentaire sur les réponses normales. À ajuster si les logs
  de production montrent des troncatures ou des réponses anormalement longues.
- **`retryTokenBudget` placée dans `claude-output.parser.ts`.** Le nom du
  module dit "parser", mais la fonction est le remède direct de
  `ClaudeResponseTruncatedError` qui y vit déjà, et l'y mettre la rend pure
  et testable sans instancier le service Nest. À déplacer si ce fichier
  devient un fourre-tout.

## Bloqué sur
Aucun blocage nécessitant une décision produit.

**Point d'attention infra (connu, contourné).** Le mount FUSE Windows→Linux
de ce sandbox interdit `unlink`, ce qui casse git (`index.lock`, `HEAD.lock`,
`tmp_obj_*`) et `pnpm install`. Contournements en place :
```
# 1. Avant CHAQUE commande git qui écrit (add, commit) : renommer les *.lock
node -e 'const fs=require("fs"),p=require("path");const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=p.join(d,e.name);if(e.isDirectory())walk(f);else if(e.name.endsWith(".lock")){try{fs.renameSync(f,f+".stale-"+Date.now());}catch{}}}};walk(".git")'
git add <fichiers>   # puis re-renommer les locks, puis :
git -c core.fsync=none commit -F <fichier-message>

# 2. Build/test/lint : hors du mount
rsync -a --exclude node_modules --exclude .git --exclude .turbo \
      --exclude '_tmp_*' --exclude dist --exclude .next ./ /tmp/build/
cd /tmp/build && CI=true corepack pnpm install --frozen-lockfile \
      --store-dir=/tmp/pnpm-store --ignore-scripts
mkdir -p /tmp/bin && printf '#!/usr/bin/env bash\nexec corepack pnpm "$@"\n' > /tmp/bin/pnpm && chmod +x /tmp/bin/pnpm
corepack pnpm --filter @seoprospect/shared build   # TOUJOURS en premier
corepack pnpm --filter @seoprospect/backend build  # / test / lint
```
⚠️ **`--exclude dist` est indispensable** (piège rencontré cette nuit) : le
dossier `packages/shared/dist` présent dans le workspace est gitignoré et
périmé ; sans l'exclure, le rsync écrase le `dist` fraîchement construit et
le backend échoue sur une fausse erreur de type (`KanbanBoard.truncated`)
qui n'existe pas dans le code source. Et toujours reconstruire `shared`
avant le backend.
Effet de bord accepté : des fichiers `.git/**/*.stale-*` s'accumulent
(non supprimables, invisibles de git, inoffensifs).

## Prochaine étape logique

1. **Vérifier qu'aucun autre refactor n'est resté non commité** en début de
   session (`git status` avant tout) — c'est ce qui a cassé le build cette
   nuit, et STATUS.md ne le mentionnait pas. Réflexe à garder.
2. `processFollowUp` est le dernier chemin du workflow à ne pas être couvert
   par des tests, alors qu'il envoie des emails réels au prospect
   (déduplication des relances, sauts de relances vides, quota). Piste
   prioritaire pour la revue "fiabilité".
3. `next build` complet du frontend à valider sur une vraie machine/CI avec
   accès internet (Google Fonts) — seul point resté rouge, a priori
   spécifique au sandbox.
4. Mémo sans urgence : `apps/backend/.eslintrc.js` s'appuie sur des paquets
   ESLint hoistés déclarés uniquement en devDependencies du frontend —
   couplage implicite à expliciter si ça devient gênant.
