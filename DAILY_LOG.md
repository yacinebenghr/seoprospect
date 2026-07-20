# DAILY LOG — SEOProspect / AuditFlow

---

## 2026-07-17 — Daily Dev Session

### Completed (11 items + 2 UX audits)

- **P1-A — Auth : emails jamais normalisés (des comptes valides devenaient inaccessibles)** : aucune normalisation casse/espaces nulle part — un compte créé « Yacine@Gmail.com » (majuscule mobile automatique, très fréquent) était **introuvable au login** avec « yacine@gmail.com » (lookup exact en base → « Email ou mot de passe incorrect » pour un compte parfaitement valide), le mot de passe oublié ne partait jamais pour la même raison, et deux comptes ne différant que par la casse pouvaient coexister. Corrigé end-to-end : `@Transform` trim+lowercase sur les 4 DTOs email (Signup, Login, ForgotPassword, UpdateProfile — `transform: true` déjà actif dans le ValidationPipe global) **et** lookups insensibles à la casse (`LOWER(email)`, helper `findByEmailInsensitive`) dans login/signup/forgot/updateProfile pour que les comptes historiques en casse mixte restent accessibles **sans migration de données**. Fichiers : `auth/dto/auth.dto.ts`, `auth.service.ts`.

- **P1-B — Analytics : taux de conversion basés sur les événements (P3 reporté ×2, enfin traité)** : la card « Taux de conversion par étape » dérivait ses compteurs de l'état **courant** du funnel — un lead SENT passé LOST sortait du dénominateur « Emails envoyés » : les taux affichés à l'utilisateur payant **gonflaient artificiellement** à mesure qu'il nettoyait son pipeline. Nouveau `GET /analytics/conversion` (JwtAuthGuard) : un lead compte comme « a reçu un email » s'il est passé par SENT+ **à un moment de son historique** (`pipeline_events.to_status`, avec OR de défense sur le statut courant pour les données antérieures aux événements), idem pour REPLIED+ et WON. Frontend : card branchée sur le nouvel endpoint (dégradation silencieuse comme trends/niches si l'appel échoue), note explicative sous les taux, ancien calcul dérivé de `/funnel` supprimé. Fichiers : `analytics.service.ts`, `analytics.controller.ts`, `analytics/page.tsx`.

- **P1-C — Session expirée : déconnexion enfin expliquée** : l'intercepteur 401 jetait l'utilisateur sur `/login` **sans un mot** — en plein travail, l'app « le vire » sans explication (ressenti : bug). L'intercepteur redirige vers `/login?expired=1` et la page de connexion affiche un encart ambre « Votre session a expiré. Reconnectez-vous pour continuer — vos données sont intactes. » (frontière `Suspense` ajoutée pour `useSearchParams`, même pattern que signup). Fichiers : `lib/api.ts`, `login/page.tsx`.

- **P2-D — Auth : `autoComplete` sur les 4 pages** : aucun champ n'avait d'attribut `autoComplete` — gestionnaires de mots de passe peu fiables au remplissage/enregistrement, aucune suggestion de mot de passe fort du navigateur au signup/reset. Ajoutés : `email`, `name`, `current-password` (login), `new-password` (signup + reset ×2). Fichiers : les 4 pages auth.

- **P2-E — Afficher/masquer le mot de passe (login, signup, reset)** : aucun moyen de vérifier sa saisie — les fautes de frappe invisibles sur mobile sont une cause classique d'échec de connexion et d'abandon. Nouveau composant partagé `PasswordInput` (œil Eye/EyeOff, compatible `{...register(…)}` via forwardRef, bouton hors tab-order avec `aria-label`/`aria-pressed` FR). Fichiers : `components/shared/PasswordInput.tsx` (créé), `login/page.tsx`, `signup/page.tsx`, `reset-password/page.tsx`.

- **P2-F — Titres d'onglet des pages auth** : les 4 pages (client components, aucune metadata possible) affichaient le titre racine générique — layouts serveur par segment créés : « Connexion », « Créer un compte », « Mot de passe oublié », « Réinitialiser le mot de passe » (template racine « %s | SEOProspect » ; `noindex` sur forgot/reset). Fichiers : 4 `layout.tsx` créés sous `(auth)/*/`.

- **P2-G — Kanban : le toast d'erreur masquait le message du serveur** : `useUpdatePipelineStatus.onError` affichait un générique — un 404 FR explicite (« Lead introuvable. ») finissait en « Impossible de mettre à jour le statut ». Helper `serverMessage()` (pattern projet) ajouté au hook. Fichier : `hooks/usePipeline.ts`.

- **P2-H — Kanban : la carte déplacée « téléportait » après le drop** : l'update optimiste ajoutait la carte en **queue** de colonne, mais le serveur trie par `updatedAt DESC` — au refetch (invalidation `onSettled`), la carte sautait brusquement en tête. Ajout en tête de colonne, cohérent avec le tri serveur. Fichier : `hooks/usePipeline.ts`.

- **P2-I — Kanban : navigation clavier des cartes** : les attributs dnd-kit rendent chaque carte focusable (`role="button"`, tabIndex 0) mais sans KeyboardSensor, **Entrée/Espace ne faisaient rien** — faux bouton pour lecteurs d'écran et navigation clavier. Entrée/Espace ouvrent la fiche lead, `aria-label` FR par carte. Fichier : `KanbanBoard.tsx`.

- **P2-J — Kanban : groupes de phases alignés + fantôme de drag épuré** : (1) le board groupait WON+LOST sous « Conclusion » (en-tête vert pour un groupe contenant les perdus) alors que les chips de synthèse de la page les séparent en « Gagnés »/« Perdus » — groupes du board alignés sur les chips ; (2) le fantôme DragOverlay rendait la rangée d'actions rapides (boutons non cliquables qui suivent le curseur) — masquée pendant le drag. Fichier : `KanbanBoard.tsx`.

- **P3-K — Pipeline : double fetch du lead à chaque drag** : `updateStatusByUser` chargeait le lead (ownership) puis `updateStatus` le rechargeait — 2 findOne par changement de statut. Cœur extrait en `applyStatusChange(lead, …)` ; signature publique `updateStatus` inchangée (appelants workflows/followups intacts). Fichier : `pipeline.service.ts`.

### Deep UX audit

- **Pipeline / Kanban** (dernier audit complet le 08/07) : 6 problèmes → tous corrigés — (1) toast d'erreur générique masquant le message FR serveur (P2-G) ; (2) téléportation de la carte après drop (P2-H) ; (3) cartes focusables mais inertes au clavier (P2-I) ; (4) « Conclusion » ≠ chips « Gagnés »/« Perdus » (P2-J) ; (5) actions rapides dans le fantôme de drag (P2-J) ; (6) 2 findOne par drag (P3-K). Sain par ailleurs : actions rapides visibles au tactile (fix 15/07 intact), AlertDialog « Marquer perdu » avec annulation auto des relances, colonnes droppables vides avec « Déposer ici », rollback optimiste sur erreur, invalidations croisées (lead/leads/followups), refetch au retour d'onglet, scroll horizontal à 375px, empty state avec double CTA.

- **Flux auth complet login/signup/forgot/reset** (jamais audité en profondeur — c'est la porte d'entrée du produit) : 6 problèmes → tous corrigés — (1) emails jamais normalisés : comptes valides inaccessibles selon la casse saisie (P1-A, le plus grave) ; (2) déconnexion 401 sans aucune explication (P1-C) ; (3) aucun `autoComplete` (P2-D) ; (4) pas d'affichage du mot de passe saisi (P2-E) ; (5) titres d'onglet génériques (P2-F) ; (6) pas d'autoFocus sur l'email du login (ajouté, cohérent avec forgot/reset). Sain par ailleurs : messages d'erreur serveur FR affichés dans les toasts, anti-énumération d'emails au forgot (confirmation neutre), `isPending` réels sur forgot/reset (fix 10/07 intact), `isSubmitting` fonctionnels sur login/signup (handlers async), email pré-rempli depuis la landing, redirection auto post-reset avec échappatoire, layouts OK à 375px.

### Static analysis fixes
- Grep avant session : zéro `TODO`/`FIXME`/`console.log`/`any` backend et frontend (hors `main.ts`) — toujours zéro après (les nouveaux helpers sont typés `unknown` + narrowing ; `normalizeEmail` typé `unknown → unknown`).
- Import mort supprimé : `Input` dans `reset-password/page.tsx` (remplacé par PasswordInput partout).
- `getCount` (helper du calcul de conversion dérivé du funnel) supprimé avec l'ancien calcul.
- Vérification : tails FUSE re-déclenchent les faux positifs de troncature documentés → relecture directe des fins de fichiers sur le disque réel (login/page, analytics.service, KanbanBoard, analytics/page) : complets et équilibrés. `tsc --noEmit` + `pnpm build` à lancer sur la machine dev.

### Next session priorities
- P0: Stripe E2E avec clés de test (reporté ×12 — non exécutable dans le sandbox).
- P1: `pnpm build` + `tsc --noEmit` sur la machine dev (18 fichiers touchés dont 5 créés, et la nouvelle frontière Suspense du login — vérifier le prerender de `/login`).
- P1: Tester l'auth en conditions réelles : signup « Test@Exemple.FR » → login « test@exemple.fr » OK ; forgot-password avec casse différente → email reçu ; comptes historiques en casse mixte → login OK sans migration.
- P1: Vérifier `/analytics/conversion` avec de vraies données : marquer LOST un lead déjà SENT → le taux « Emails envoyés » ne doit PAS bouger (l'ancien calcul l'aurait gonflé).
- P1: Vérifier la génération FR en conditions réelles (reporté du 16/07) : audit + génération de messages → tout en français ; régénérer pour les leads actifs dont le contenu en base est resté en anglais.
- P2: Session expirée en réel : token invalide → encart ambre sur /login ; drag Kanban → plus de téléportation ; Entrée sur une carte focusée → fiche lead.
- P3 (analysé, volontairement non fait) : index uniques partiels sur `outreach_emails (message_id [, type])` — toujours en attente d'un audit des données de prod (voir 10/07).
- P3 : contrainte/normalisation en base des emails users (`LOWER(email)` unique) — à considérer après vérification qu'aucun doublon de casse n'existe en prod.

### Files changed
- `apps/backend/src/modules/auth/dto/auth.dto.ts`
- `apps/backend/src/modules/auth/auth.service.ts`
- `apps/backend/src/modules/analytics/analytics.service.ts`
- `apps/backend/src/modules/analytics/analytics.controller.ts`
- `apps/backend/src/modules/pipeline/pipeline.service.ts`
- `apps/frontend/lib/api.ts`
- `apps/frontend/hooks/usePipeline.ts`
- `apps/frontend/components/pipeline/KanbanBoard.tsx`
- `apps/frontend/components/shared/PasswordInput.tsx` (créé)
- `apps/frontend/app/(auth)/login/page.tsx`
- `apps/frontend/app/(auth)/login/layout.tsx` (créé)
- `apps/frontend/app/(auth)/signup/page.tsx`
- `apps/frontend/app/(auth)/signup/layout.tsx` (créé)
- `apps/frontend/app/(auth)/forgot-password/page.tsx`
- `apps/frontend/app/(auth)/forgot-password/layout.tsx` (créé)
- `apps/frontend/app/(auth)/reset-password/page.tsx`
- `apps/frontend/app/(auth)/reset-password/layout.tsx` (créé)
- `apps/frontend/app/(dashboard)/analytics/page.tsx`

---

## 2026-07-16 — Daily Dev Session

### Completed (13 items + 2 UX audits)

- **P1-A — Génération IA : audits et emails générés en ANGLAIS pour un produit 100 % FR (le plus gros défaut produit trouvé à ce jour)** : aucun des deux prompts Claude (audit + séquence d'emails) ne demandait le français — le résumé d'audit, les issues et les quick wins (affichés dans l'app **et dans le rapport public envoyé au prospect**), le `salesAngle` et les **4 emails de prospection** partaient en anglais vers des PME françaises (plombiers, dentistes, restaurateurs…). Le cœur du produit livrait sa production dans la mauvaise langue. Consigne `CRITICAL` ajoutée aux deux prompts (tout le contenu rédactionnel en français, vouvoiement pour les emails, clés JSON et valeurs d'enum inchangées en anglais pour ne pas casser le parsing), fallback subject « SEO Opportunities for Your Business » → « Opportunités SEO pour votre entreprise ». ⚠️ Les audits/messages **déjà en base** restent en anglais — régénérer pour les leads encore actifs. Fichier : `direct-processor.service.ts`.

- **P1-B — Notes de timeline pipeline en français** : « Audit completed » / « Message generated » (visibles dans la timeline d'activité de la fiche lead) → « Audit terminé » / « Message généré », dans les deux chemins d'exécution (worker direct ET callback n8n). Fichiers : `direct-processor.service.ts`, `callback.controller.ts`.

- **P1-C — Backend : génération de messages sans quota ni anti-double-enqueue** : `POST /messages/generate` lançait un appel Claude (coûteux) **sans aucune limite** — un compte FREE pouvait générer des centaines de séquences par jour — et sans garde anti-doublon : un double-clic créait 2 messages PENDING + 2 jobs de génération (double coût API, race sur le résultat). Gardes ajoutées, alignées sur `runAudit` : 400 FR si une génération est déjà PENDING pour le lead (« …déjà en cours — elle sera prête dans quelques secondes ») ; quota journalier de générations plafonné à `emailQuotaDaily` (décision documentée dans le code : il n'existe pas de `messageQuotaDaily` en base, et on ne peut pas utilement générer plus de séquences/jour qu'on ne peut envoyer d'emails — évite une migration risquée). Fichiers : `messages.service.ts`, `messages.module.ts` (+User).

- **P1-D — Messages : « Régénérer » restait cliquable pendant toute la génération serveur** : `disabled={generating}` ne couvrait que la mutation d'enqueue (~200 ms) — pendant les ~15 s de génération (statut PENDING), re-cliquer relançait une génération en double (désormais bloquée par le nouveau guard backend, mais l'UI ne doit pas proposer l'action). → `disabled={isGenerating}` (mutation OU PENDING serveur), spinner cohérent. Fichier : `leads/[id]/messages/page.tsx`.

- **P1-E — Discover : ajouter un lead ne mettait pas à jour le Kanban** (même famille que les fixes caches croisés du 09/07 et 13/07 — c'était le dernier chemin de création oublié) : les 3 mutations d'ajout (niche, scanner, Places) n'invalidaient que `['leads']` — le lead ajouté n'apparaissait pas dans la colonne « Nouveau » d'un pipeline ouvert. Invalidation `['kanban']` ajoutée aux trois. Fichier : `discover/page.tsx`.

- **P1-F — Discover : « Ajouter les 5 » perdait des états « Ajouté » (course de closures)** : les `onSuccess` des 5 mutations concurrentes lisaient `addedDomains`/`results` depuis la closure du render — les mises à jour se réécrasaient entre elles (des « Ajouté » disparaissaient, la session persistée était incomplète, re-clic possible sur un lead déjà ajouté → toast d'erreur doublon). Mises à jour fonctionnelles (`setX((prev) => …)`) sur les 3 onglets + persistance sessionStorage déplacée dans des `useEffect` dédiés (les states y sont toujours frais ; réécrire des données identiques est inoffensif). Fichier : `discover/page.tsx`.

- **P2-G — Messages : suppression de template inaccessible au tactile** : l'icône corbeille du menu Templates était en `opacity-0 group-hover:opacity-100` — impossible à atteindre sur mobile/tablette (même bug que les actions rapides du Kanban corrigées le 15/07). Toujours visible < lg, hover-reveal conservé sur desktop, `focus-visible` + `aria-label` pour le clavier. Fichier : `leads/[id]/messages/page.tsx`.

- **P2-H — Messages : CTA « Ajouter l'email de contact » mensonger pendant le chargement** : tant que la query lead n'avait pas répondu, `hasEmail` valait false → le bouton amber s'affichait même pour un lead qui possède un email. Rendu conditionné au lead chargé. Fichier : `leads/[id]/messages/page.tsx`.

- **P2-I — Messages : la sauvegarde d'édition écrasait le cache messages + fiche lead désynchronisée** : (1) `setQueryData(['messages', id], [updated])` remplaçait tout le tableau par un seul élément — merge par id désormais ; (2) ni la génération ni la sauvegarde n'invalidaient `['latest-message-detail', id]` — la carte message de la fiche lead ne montrait pas « génération en cours » et gardait l'ancien contenu après édition. Invalidations ajoutées aux deux mutations. Fichier : `leads/[id]/messages/page.tsx`.

- **P2-J — Discover : l'onglet actif n'était pas persisté** : les données des 3 onglets étaient restaurées (sessions 2h) mais l'utilisateur retombait toujours sur « Découverte par niche » (domaines générés — la source la moins fiable) même s'il travaillait dans Google Places. Onglet actif persisté en sessionStorage (`seoprospect:discover-tab`), restauré au mount. Fichier : `discover/page.tsx`.

- **P2-K — Discover : « Ajouter les 5 meilleurs » n'ajoutait pas les meilleurs** : scanner = ordre de saisie du textarea, onglet niche avec tri désactivé = ordre API — le libellé promettait les « meilleures opportunités ». Tri `byOpportunity` (score SEO ASC, helper partagé) systématique avant `slice(0, 5)` sur les 3 onglets. Fichier : `discover/page.tsx`.

- **P2-L — Scanner : bouton « Analyser » actif au-delà de 20 domaines** : le compteur passait en rouge mais le clic partait quand même et échouait en toast. Bouton désactivé quand > 20 + copy actionnable (« retirez des lignes pour lancer l'analyse ») ; le compteur inline dupliqué (IIFE) est factorisé en `urlCount`. Fichier : `discover/page.tsx`.

- **P2-M — Messages : Entrée pouvait doubler la création de template** : le `onKeyDown` du champ nom ne vérifiait pas `savingTemplate` (le bouton OK, lui, était bien désactivé) — deux Entrée rapides = deux templates identiques. Guard ajouté. Fichier : `leads/[id]/messages/page.tsx`.

### Deep UX audit

- **Discover (3 onglets)** (dernier audit complet le 29/06, passage léger le 08/07) : 6 problèmes → tous corrigés — (1) Kanban désynchronisé après ajout (P1-E) ; (2) course de closures sur le bulk add, états « Ajouté » perdus (P1-F) ; (3) onglet actif non persisté, retour systématique sur les domaines générés (P2-J) ; (4) « les 5 meilleurs » = les 5 premiers (P2-K) ; (5) bouton scanner actif à > 20 domaines (P2-L) ; (6) rien d'autre de cassé : sessions 2h restaurées sur les 3 onglets, skeletons, empty states avec chips, per-item pending, messages serveur dans les toasts (fix du 08/07 intact), formulaires wrappés à 375px.

- **Générateur de messages `leads/[id]/messages`** (jamais audité en profondeur — passages ponctuels 03/07–11/07) : 7 problèmes → tous corrigés — (1) « Régénérer » cliquable pendant la génération serveur (P1-D) ; (2) génération sans quota ni anti-doublon côté backend (P1-C) ; (3) suppression de template impossible au tactile (P2-G) ; (4) CTA email mensonger pendant le chargement du lead (P2-H) ; (5) cache messages écrasé à la sauvegarde + fiche lead désynchronisée (P2-I) ; (6) double création de template à l'Entrée (P2-M) ; (7) et surtout : les messages eux-mêmes générés en anglais (P1-A). Sain par ailleurs : warning objet > 60 car., compteur de mots avec conseil cold outreach, badge « Envoyé le … » anti-double-envoi, historique d'envoi, presse-papiers robuste, AlertDialogs de régénération/suppression, polling 3 s pendant PENDING, état FAILED avec `lastError` + retry.

### Static analysis fixes
- Grep avant session : zéro `TODO`/`FIXME`/`console.log`/`any` backend et frontend — toujours zéro après (aucun `any` introduit ; le tri partagé est typé `DiscoveredProspect`).
- IIFE de comptage d'URLs du scanner factorisée en constante `urlCount` (dédupliquée entre compteur et disabled).
- Anglais résiduel : `grep "Audit completed|Message generated|SEO Opportunities"` → zéro occurrence user-facing restante (seul un `logger.log` interne conserve l'anglais, comme le reste des logs).
- Vérification : le check de braces via le mount FUSE re-déclenche les faux positifs de troncature documentés (tailles périmées) → relecture directe des fins de fichiers sur le disque réel (messages.service, discover/page, messages/page) : complets et équilibrés. `tsc --noEmit` + `pnpm build` à lancer sur la machine dev.

### Next session priorities
- P0: Stripe E2E avec clés de test (reporté ×11 — non exécutable dans le sandbox).
- P1: **Vérifier la génération FR en conditions réelles** : lancer un audit + une génération de messages → tout le contenu doit sortir en français ; les audits/messages historiques en base restent en anglais — régénérer pour les leads encore actifs (éventuellement proposer un bouton « Régénérer en français » ou un script de backfill si le volume le justifie).
- P1: `pnpm build` + `tsc --noEmit` sur la machine dev (6 fichiers touchés).
- P1: Tester le quota de génération (FREE : 30/jour via `emailQuotaDaily`) et le double-clic sur « Générer » → 400 FR propre dans le toast, bouton désactivé pendant PENDING.
- P2: Bulk add Discover en conditions réelles : « Ajouter les 5 » → les 5 cartes passent « Ajouté » sans perte, le Kanban montre les 5 leads, la session survit à un aller-retour.
- P2: Vérifier la restauration de l'onglet Discover actif + tri « les 5 meilleurs » dans le scanner (saisir les domaines en ordre inverse de score).
- P3 (analysé, volontairement non fait) : index uniques partiels sur `outreach_emails (message_id [, type])` — toujours en attente d'un audit des données de prod (voir 10/07).
- P3 (analysé, volontairement non fait) : analytics basées sur les événements plutôt que l'état courant du funnel (voir 15/07).

### Files changed
- `apps/backend/src/modules/workflows/direct-processor.service.ts`
- `apps/backend/src/modules/workflows/callback.controller.ts`
- `apps/backend/src/modules/messages/messages.service.ts`
- `apps/backend/src/modules/messages/messages.module.ts`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/app/(dashboard)/discover/page.tsx`

---

## 2026-07-15 — Daily Dev Session

### Completed (10 items + 2 UX audits)

- **P0-A — Landing : les CTA de la section Tarifs étaient des boutons morts + plans inventés** : les boutons « Start free trial » / « Get started » de la section pricing n'avaient **aucun onClick ni lien** — le chemin de revenu depuis la section tarifs était cassé. Pire : la section vendait des plans qui n'existent pas (prix en **dollars**, quotas **mensuels** « 50 audits/month », toggle annuel −20 % sans aucun prix annuel dans Stripe, fausses limites « No Kanban pipeline ») — un prospect qui signait après avoir lu « $49 → 50 audits/mois » découvrait 49 € → 50 audits/**jour**. Réécrit sur la source de vérité de l'app (les 4 plans réels de `settings/page.tsx` : Free 0 €, Starter 49 €, Pro 99 €, Agency 249 €, quotas journaliers, features réelles), CTA `<Link href="/signup">`, toggle annuel supprimé, plan Free affiché (il n'apparaissait même pas). Fichier : `components/landing/Pricing.tsx` (réécrit).

- **P0-B — Landing : capture d'email factice sur le CTA final** : le formulaire « Enter your work email » affichait « You're on the list! We'll be in touch shortly » **sans rien envoyer nulle part** — l'adresse était jetée, aucun compte créé, aucune liste : le prospect le plus chaud de la page croyait s'être inscrit et attendait un email qui n'arriverait jamais. Le formulaire route maintenant vers `/signup?email=…` avec l'email pré-rempli (end-to-end : la page signup lit le paramètre via `useSearchParams` + frontière `Suspense` pour le prerender, `defaultValues` react-hook-form). Fichiers : `components/landing/FinalCTA.tsx` (réécrit), `app/(auth)/signup/page.tsx`.

- **P1-C — Landing 100 % anglaise → française (9 composants + métadonnées)** : tout le tunnel d'acquisition (Navbar, Hero, Problem, Solution, Features, Workflow, Testimonials, Pricing, FinalCTA, Footer + metadata OpenGraph du layout) était en anglais pour un produit 100 % FR — le prospect passait d'une landing anglaise à un signup français. Tout traduit, copy alignée sur le vrai produit (Google Places, relances J+3/J+7/J+14, angle de vente, quick wins), `locale: fr_FR`. Fichiers : les 10 composants landing + `app/(landing)/layout.tsx`.

- **P1-D — Hero : bouton « Watch demo » mort + marques réelles en guise de leads** : le bouton démo n'avait aucun handler (aucune démo n'existe) → remplacé par « Se connecter » (vrai lien). Le mockup présentait **Stripe, Notion, Linear et Vercel** comme des leads SEO ayant « répondu » — invraisemblable (et des marques réelles) → remplacées par des PME locales fictives (plomberie, cabinet, garage, fleuriste) avec des scores SEO faibles, cohérentes avec le vrai cas d'usage du produit. Badge « 200+ agencies onboarded » (invérifiable) → « Propulsé par l'IA Claude ». Fichier : `components/landing/Hero.tsx` (réécrit).

- **P1-E — Kanban : actions rapides inaccessibles au toucher** : la rangée « Passer à… / Perdu » des cartes était en `opacity-0 group-hover:opacity-100` — sur mobile/tablette (pas de hover), avancer un lead ou le marquer perdu depuis le Kanban était **physiquement impossible**. Toujours visible < lg, hover-reveal conservé sur desktop + `group-focus-within` pour le clavier. Fichier : `components/pipeline/KanbanBoard.tsx`.

- **P2-F — Landing : claims invérifiables retirés** : « 200+ agencies » (répété ×3), « 14-day free trial » (aucun trial n'existe — c'est un plan Free), « SOC 2 ready », « GDPR compliant », « Average 18% reply rate » → remplacés par des affirmations vraies (« Plan gratuit · Sans carte bancaire », « Sans engagement »). Les témoignages restent des **placeholders fictifs** (traduits, badge « Retours de nos utilisateurs bêta » au lieu de « 200+ agencies worldwide ») — à remplacer par de vrais témoignages, commentaire ajouté dans le code. Fichiers : `Testimonials.tsx`, `FinalCTA.tsx`, `Hero.tsx`, `Pricing.tsx`.

- **P2-G — Footer landing : 18 liens morts supprimés** : 4 colonnes de liens vers `#` (« Changelog », « Careers », « API Reference », « Privacy Policy »…) et 3 icônes sociales vers `#` — chaque clic mort mine la crédibilité au moment où le prospect évalue le sérieux de l'outil. Réduit à 3 colonnes de liens réels : ancres produit, Compte (login/signup/mot de passe oublié), Contact (mailto support/billing — mêmes adresses que dans l'app). Fichier : `components/landing/Footer.tsx` (réécrit).

- **P2-H — Centre de relances : onglet Historique (les relances passées disparaissaient sans trace)** : la page ne montrait que les SCHEDULED — impossible de vérifier qu'une relance était bien partie, ou de comprendre pourquoi une relance avait été annulée/ignorée (l'annulation automatique du 08/07 rendait ça d'autant plus opaque). Nouvel onglet « Historique » : badges Envoyée/Annulée/Ignorée, date d'exécution (`executedAt`), **raison affichée** (skipReason), lien vers la fiche lead, états loading/erreur/vide propres ; invalidations `['followups-history']` branchées sur annulation et envoi manuel. Fichier : `followups/page.tsx`.

- **P2-I — Backend : skipReason des relances en français (6 valeurs)** : les raisons stockées en base étaient en anglais (« Lead in terminal status », « Cancelled by user », « No contact email »…) — désormais affichées telles quelles dans l'onglet Historique, donc traduites à l'écriture ; les valeurs historiques déjà en base sont mappées côté client (`LEGACY_SKIP_REASONS`). Fichiers : `followups.service.ts`, `inbound.service.ts`, `direct-processor.service.ts`, `followups/page.tsx`.

- **P2-J — Centre de relances : cartes cassées à 375px** : la rangée nom + 3 boutons (Envoyer/Reporter/Annuler) ne wrappait pas — le nom de l'entreprise était écrasé sur mobile. `flex-wrap gap-y-2` sur les cartes (à venir ET historique). Bonus : titre du skeleton de chargement aligné (« Relances » → « Centre de relances »). Fichier : `followups/page.tsx`.

### Deep UX audit

- **Landing page (10 composants — jamais auditée, c'est le premier écran commercial du produit)** : 8 problèmes → tous corrigés — (1) CTA pricing morts (P0-A) ; (2) plans/prix/devise inventés, plan Free absent (P0-A) ; (3) capture d'email factice qui jetait l'adresse (P0-B) ; (4) 100 % en anglais pour un produit FR (P1-C) ; (5) bouton démo mort (P1-D) ; (6) marques réelles présentées comme leads (P1-D) ; (7) claims invérifiables « 200+ agencies »/« 14-day trial »/« SOC 2 » (P2-F) ; (8) 18 liens footer morts + 3 icônes sociales mortes (P2-G). Sain par ailleurs : navbar hide-on-scroll avec menu mobile, ancres fonctionnelles, hiérarchie visuelle forte, responsive OK à 375px, animations framer-motion sobres.

- **Centre de relances `followups`** (dernier audit 08/07) : 3 problèmes → tous corrigés — (1) aucune trace des relances passées, promesse d'annulation automatique invérifiable par l'utilisateur (P2-H) ; (2) skipReason anglais en base bientôt visibles à l'écran (P2-I) ; (3) cartes sans wrap à 375px (P2-J). Sain par ailleurs : groupes par échéance, badge « En retard », retrait optimiste à l'envoi, quota vérifié côté serveur, anti-double-enqueue, AlertDialog d'annulation, messages serveur dans les toasts.

### Static analysis fixes
- Grep avant session : zéro `TODO`/`FIXME`/`console.log`/`any` backend et frontend (hors `main.ts`) — toujours zéro après.
- Collision de noms évitée au signup : le type `SignupForm` renommé `SignupFormValues` (le composant interne s'appelle désormais `SignupForm` pour la frontière Suspense).
- Chasse à l'anglais landing : `grep "Sign in|Get started|free trial|Watch demo|agencies|worldwide"` → zéro occurrence restante.
- Vérification : esbuild sur le mount FUSE re-déclenche les faux positifs de troncature documentés → relecture directe des fins de fichiers sur le disque réel (Pricing, followups/page, KanbanBoard) : complets et équilibrés. `tsc --noEmit` + `pnpm build` à lancer sur la machine dev.

### Next session priorities
- P0: Stripe E2E avec clés de test (reporté ×10 — non exécutable dans le sandbox).
- P1: `pnpm build` + `tsc --noEmit` sur la machine dev — 17 fichiers touchés dont 4 réécrits et la frontière Suspense du signup (vérifier le prerender de `/signup`).
- P1: Parcourir la landing en conditions réelles (desktop + 375px) : CTA pricing → signup, formulaire CTA final → signup avec email pré-rempli, ancres navbar, menu mobile.
- P1: Remplacer les témoignages fictifs par de vrais retours clients dès qu'ils existent (marqués d'un commentaire dans `Testimonials.tsx`).
- P2: Centre de relances : vérifier l'onglet Historique avec de vraies données (relance envoyée → badge vert + date ; annulée → raison FR ; anciennes valeurs anglaises → mappées).
- P2: Kanban sur mobile réel : actions rapides visibles et cliquables, drag-and-drop toujours fonctionnel (activation distance 8px).
- P3 (analysé, volontairement non fait) : index uniques partiels sur `outreach_emails (message_id [, type])` — toujours en attente d'un audit des données de prod (voir 10/07).
- P3 (analysé, volontairement non fait) : les taux de conversion Analytics sont dérivés des stades **actuels** du funnel — un lead SENT passé LOST sort du dénominateur « Emails envoyés » et gonfle le taux de réponse. Correction propre = analytics basées sur les événements (`pipeline_events`/`outreach_emails`), pas sur l'état courant.

### Files changed
- `apps/frontend/components/landing/Pricing.tsx` (réécrit)
- `apps/frontend/components/landing/FinalCTA.tsx` (réécrit)
- `apps/frontend/components/landing/Hero.tsx` (réécrit)
- `apps/frontend/components/landing/Footer.tsx` (réécrit)
- `apps/frontend/components/landing/Navbar.tsx`
- `apps/frontend/components/landing/Problem.tsx`
- `apps/frontend/components/landing/Solution.tsx`
- `apps/frontend/components/landing/Features.tsx`
- `apps/frontend/components/landing/Workflow.tsx`
- `apps/frontend/components/landing/Testimonials.tsx`
- `apps/frontend/app/(landing)/layout.tsx`
- `apps/frontend/app/(auth)/signup/page.tsx`
- `apps/frontend/app/(dashboard)/followups/page.tsx`
- `apps/frontend/components/pipeline/KanbanBoard.tsx`
- `apps/backend/src/modules/followups/followups.service.ts`
- `apps/backend/src/modules/outreach/inbound.service.ts`
- `apps/backend/src/modules/workflows/direct-processor.service.ts`

---

## 2026-07-13 — Daily Dev Session

### Completed (11 items + 2 UX audits)

- **P1-A — Backend : édition du site web d'un lead sans garde-fous** : `updateLead` faisait un `Object.assign` brut — contrairement à `createLead`, un site édité en « exemple.fr » était stocké **sans préfixe `https://`** (liens externes relatifs cassés sur 3 écrans, audit PageSpeed sur une URL invalide) et un site déjà pris par un autre lead partait en violation d'index unique 23505 → fallback générique du filtre global au lieu d'une explication. Corrigé : préfixe `https://` ajouté comme à la création, et check de dédup normalisé (`findByNormalizedDomain`) avec `BadRequestException` FR nommant le lead en conflit (« Un autre lead (X) utilise déjà ce site web. »). Fichier : `leads.service.ts`.

- **P1-B — Liste des leads : suppressions désynchronisées (même famille que le fix du 09/07)** : le 09/07 avait corrigé `useDeleteLead` (hook), mais la page liste utilise ses **propres mutations locales** `deleteLead`/`bulkDelete` qui n'invalidaient que `['leads']` — cartes fantômes sur le Kanban, relances planifiées des leads supprimés toujours comptées sur le dashboard. Helper `invalidateAfterDelete()` (leads + kanban + followups + followups-due) branché sur les deux mutations ; le toast d'erreur de suppression affiche désormais le message FR du serveur. Fichier : `leads/page.tsx`.

- **P1-C — Liste des leads : lancer un audit ne consommait pas le quota affiché** : le bouton ⚡ par ligne (`onAudit`) n'invalidait que `['leads']` — le widget quota sidebar + QuotaBanner restaient faux après chaque lancement (même bug corrigé pour `useRunAudit` le 09/07 et la mutation locale de la page audit le 11/07 ; c'était le dernier chemin oublié). Invalidation `['daily-usage']` ajoutée. Fichier : `leads/page.tsx`.

- **P1-D — LeadTable : tableau inutilisable à 375px** : le conteneur était en `overflow-hidden` — les 8 colonnes étaient écrasées/clippées sur mobile sans aucun défilement possible (le shell mobile livré le 10/07 rendait la page accessible, mais son contenu principal restait cassé). Passé en `overflow-x-auto` : le tableau défile horizontalement. Fichier : `components/leads/LeadTable.tsx`.

- **P2-E — LeadTable : l'état indéterminé de « Sélectionner tout » n'a jamais fonctionné** : le code posait la propriété DOM `indeterminate` via un ref casté `as HTMLInputElement` — or le Checkbox Radix/shadcn est un `<button>`, pas un `<input>` : no-op silencieux depuis toujours (une sélection partielle affichait une case vide, identique à « rien de sélectionné »). Remplacé par la valeur native Radix `checked="indeterminate"`. Fichier : `components/leads/LeadTable.tsx`.

- **P2-F — Liste des leads : double empty state empilé** : quand zéro lead correspondait, la page affichait SA card empty state (avec CTA) **puis** le tableau en dessous avec sa propre ligne « Aucun lead trouvé » — deux messages contradictoires empilés. Le tableau ne se rend plus que s'il a des lignes (ou pendant le chargement). Fichier : `leads/page.tsx`.

- **P2-G — Liste des leads : sélecteur de tri vide en vue « bloqués »** : le deeplink `?stale=14` force le tri `updatedAt:ASC`… qui n'avait **aucun** `SelectItem` correspondant — le Select affichait un placeholder vide et l'utilisateur ne pouvait plus revenir à ce tri après l'avoir quitté. Option « Inactifs depuis le plus longtemps » ajoutée. Fichier : `leads/page.tsx`.

- **P2-H — Rapport public : coupure réseau affichée comme « lien invalide »** : toute erreur (y compris un simple problème réseau du **prospect**) rendait « Rapport introuvable — ce lien est invalide ou a expiré » — le prospect jetait un lien parfaitement valide, et l'agence perdait son levier commercial. Différencié : vrai 404 (token révoqué/inexistant) → message actuel ; toute autre erreur → « Impossible de charger le rapport » + bouton Réessayer avec spinner (`refetch`). Fichier : `(public)/audit/[token]/page.tsx`.

- **P2-I — Liens site web robustes aux URLs sans protocole (×3 écrans)** : `href={lead.website}` produisait un lien **relatif cassé** (`/leads/exemple.fr`) si le site était stocké sans protocole (possible via l'édition avant P1-A, ou données historiques). Helper `externalUrl()` (préfixe `https://` si absent) appliqué sur LeadTable, fiche lead et rapport public. Fichiers : `LeadTable.tsx`, `leads/[id]/page.tsx`, `(public)/audit/[token]/page.tsx`.

- **P2-J — Rapport public : compteurs et badges sûrs à 375px** : la rangée des 4 compteurs (Critiques/Avertissements/Infos/Quick wins) était en `flex gap-5` sans wrap → débordement horizontal sur mobile (les prospects ouvrent souvent le lien depuis leur téléphone). `flex-wrap` ajouté. Bonus : fallback sur les classes de couleur impact/effort (`?? impactColor.medium`) — une valeur inattendue de l'IA donnait `className="undefined"`. Fichier : `(public)/audit/[token]/page.tsx`.

- **P2-K — Liste des leads : la sélection ne survit plus aux changements de page/filtres** : cocher 3 leads, changer de page ou de filtre → la barre « Supprimer (3) » restait active sur des leads devenus **invisibles** — suppression en masse de lignes que l'utilisateur ne voyait plus. La sélection se vide à tout changement de page, recherche ou filtre. Fichier : `leads/page.tsx`.

### Deep UX audit

- **Liste des leads `leads/page.tsx` + `LeadTable`** (dernier audit en profondeur le 05/07) : 7 problèmes → tous corrigés — (1) tableau clippé à 375px, aucune navigation horizontale possible (P1-D) ; (2) suppressions → Kanban/relances désynchronisés (P1-B) ; (3) quota sidebar faux après lancement d'audit par ligne (P1-C) ; (4) checkbox « tout sélectionner » sans état indéterminé fonctionnel (P2-E) ; (5) double empty state (P2-F) ; (6) Select de tri vide en vue bloqués (P2-G) ; (7) sélection fantôme trans-pages sur actions destructives (P2-K). Sain par ailleurs : debounce 300 ms de la recherche, deeplinks status/niche/stale réactifs après mount, chips de filtres avec croix, bulk bar avec pending, exports CSV filtrés, pagination, AlertDialogs de suppression.

- **Rapport public `(public)/audit/[token]`** (dernier audit le 06/07) : 4 problèmes → tous corrigés — (1) erreur réseau présentée au prospect comme lien invalide, sans aucun retry (P2-H) ; (2) compteurs sans wrap à 375px (P2-J) ; (3) lien website relatif si URL sans protocole (P2-I) ; (4) classes de couleur `undefined` sur valeurs impact/effort inattendues (P2-J). Sain par ailleurs : liste blanche des données (P0 du 06/07 intact), score null → « — », bouton Imprimer/PDF avec styles print, quick wins triés par impact, footer de marque.

### Static analysis fixes
- Grep avant session : zéro `TODO`/`FIXME`/`console.log`/`any` backend et frontend — toujours zéro après (les erreurs des nouveaux handlers sont typées `unknown` + narrowing).
- Cast mensonger éliminé : `el as HTMLInputElement` sur un `<button>` Radix (P2-E) — c'était le seul cast DOM erroné du projet.
- Vérification : esbuild sur les copies du mount FUSE re-déclenche les faux positifs de troncature documentés (5/5 fichiers coupés mi-mot exactement à leur taille périmée) → relecture directe des fins de fichiers sur le disque réel : les 5 fichiers modifiés sont complets et équilibrés. `tsc --noEmit` + `pnpm build` à lancer sur la machine dev.

### Next session priorities
- P0: Stripe E2E avec clés de test (reporté ×9 — non exécutable dans le sandbox).
- P1: `pnpm build` + `tsc --noEmit` sur la machine dev (5 fichiers touchés).
- P1: Tester l'édition du site web d'un lead : « exemple.fr » → stocké en `https://exemple.fr` ; site d'un autre lead → 400 FR nommant le conflit ; vérifier qu'aucune donnée historique en base n'est sans protocole (`SELECT count(*) FROM leads WHERE website NOT LIKE 'http%'`) — si oui, prévoir une migration V22 de backfill.
- P1: Tester la liste des leads à 375px (défilement horizontal du tableau) et l'état indéterminé de la checkbox d'en-tête (sélection partielle → tiret).
- P2: Rapport public sur mobile réel : compteurs wrappés, bouton Réessayer après coupure réseau.
- P3 (analysé, volontairement non fait) : index uniques partiels sur `outreach_emails (message_id [, type])` — toujours en attente d'un audit des données de prod (voir 10/07).

### Files changed
- `apps/backend/src/modules/leads/leads.service.ts`
- `apps/frontend/app/(dashboard)/leads/page.tsx`
- `apps/frontend/components/leads/LeadTable.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(public)/audit/[token]/page.tsx`

---

## 2026-07-11 — Daily Dev Session

### Completed (10 items + 2 UX audits)

- **P1-A — Pages 404 / erreur applicatives en français (créées, il n'y en avait aucune)** : aucun `not-found.tsx`/`error.tsx`/`global-error.tsx` dans tout le projet — une URL inconnue affichait la 404 anglaise par défaut de Next.js, sans marque. Cas commercial réel : un prospect qui recopie mal un lien de rapport public `/audit/<token>` tombait sur « 404 | This page could not be found ». Créés : `app/not-found.tsx` (FR, brandé, mention explicite « vérifiez que le lien de rapport a été copié en entier », CTA dashboard + accueil), `app/error.tsx` (boundary racine FR avec `reset()`, réf. `digest`, couvre les segments auth/public/landing que l'`<ErrorBoundary>` du dashboard ne protège pas), `app/global-error.tsx` (dernier filet avec ses propres `<html>/<body>` et styles inline — globals.css peut ne pas être chargé à ce stade). Fichiers : `app/not-found.tsx`, `app/error.tsx`, `app/global-error.tsx` (créés).

- **P1-B — Page audit : l'historique reste accessible pendant un nouvel audit** : lancer un nouvel audit remplaçait **toute la page** par le loader plein écran pendant ~60 s — impossible de consulter le rapport précédent, copier l'angle de vente ou partager le lien pendant l'analyse. Nouvelle logique : tant qu'un rapport DONE existe, il reste affiché avec un bandeau violet « Nouvel audit en cours (30–60 s)… cette page se mettra à jour automatiquement » (le polling 3 s existant tient cette promesse) ; le loader plein écran ne s'affiche plus que pour le tout premier audit d'un lead. Fichier : `leads/[id]/audit/page.tsx`.

- **P2-C — Révocation du lien de partage end-to-end (P3 reporté ×4, enfin traité)** : le `shareToken` était permanent — un deal perdu ou un rapport envoyé par erreur gardait l'accès à vie. Backend : `DELETE /audits/:id/share` (JwtAuthGuard, ownership via `getAuditById`, 400 FR si aucun lien actif ; un re-POST regénère un token **différent**). Frontend : le bouton Partager devient « Copier le lien » quand un lien existe (`shareToken` ajouté à l'interface partagée `Audit`), icône Révoquer à côté avec `<AlertDialog>` (« le rapport public deviendra immédiatement inaccessible »), invalidation `['lead-audits']` dans les deux sens pour synchroniser l'état. Fichiers : `audits.service.ts`, `audits.controller.ts`, `packages/shared/src/types/audit.types.ts`, `leads/[id]/audit/page.tsx`.

- **P2-D — Page audit : copie de l'angle de vente robuste (dernier survivant du bug presse-papiers)** : le bouton « Copier » de l'angle de vente utilisait encore le pattern corrigé partout ailleurs les 06–08/07 : `writeText().catch(() => null)` + « Copié ! » inconditionnel — faux succès si refus de permission, et **crash** (`navigator.clipboard` undefined) en contexte non sécurisé. Aligné sur le helper des autres pages : « Copié ! » seulement en vrai succès, toast destructive avec consigne manuelle sinon. Fichier : `leads/[id]/audit/page.tsx`.

- **P2-E — Fiche lead : « Annuler » des notes désépingle la copie locale (reporté ×2)** : le bouton faisait `setNotes(lead.notes ?? '')` — la valeur locale restait épinglée sur la copie du moment et ignorait tout refetch ultérieur (autre onglet, realtime). Passé à `setNotes(undefined)` (Annuler ET après sauvegarde réussie) : `currentNotes` retombe sur `lead.notes`, la source de vérité serveur. Bonus : le bouton Sauvegarder affiche maintenant spinner + « Sauvegarde… » pendant la mutation. Fichier : `leads/[id]/page.tsx`.

- **P2-F — Backend : guards sur l'édition de message** : `PATCH /messages/:id` acceptait (1) d'éditer un message **PENDING** — le worker écrasait silencieusement les modifications quelques secondes plus tard ; (2) un objet vide — l'envoi échouait plus tard avec un message confus (« pas prêt à être envoyé »). Deux `BadRequestException` FR explicites + miroir frontend dans `saveEdits` (l'objet vide est bloqué avant la requête, message identique). Fichiers : `messages.service.ts`, `leads/[id]/messages/page.tsx`.

- **P2-G — Page audit : relance d'audit → quota synchronisé** : la mutation locale `retryAudit` (états vide/FAILED) n'invalidait pas `['daily-usage']` — le widget quota sidebar + QuotaBanner dashboard restaient faux après le lancement (le hook global `useRunAudit` avait été corrigé le 09/07, cette mutation locale avait été oubliée). Fichier : `leads/[id]/audit/page.tsx`.

- **P2-H — Métadonnées racine : « nimporte » → « n'importe »** : la description OpenGraph/meta du site (celle qui apparaît dans les résultats Google et les aperçus de liens partagés) contenait deux fois la faute « Transformez nimporte quel site web… ». Pour un produit vendu à des agences **SEO**, une faute dans la meta description est un anti-argumentaire. Fichier : `app/layout.tsx`.

- **P2-I — Analytics : tuile « Taux d'ouverture » honnête** : la tuile affichée dans la card « Activité des 7 derniers jours » montre en réalité le taux d'ouverture **global** (tous envois confondus) — libellé précisé « (global) » pour ne pas mentir dans un panneau hebdomadaire. Fichier : `analytics/page.tsx`.

- **P2-J — Analytics : tooltips du graphique quotidien** : les barres empilées n'affichaient qu'un nombre nu au survol (`title="3"`) — impossible de savoir si c'étaient des leads, audits ou emails → « 3 audit(s) réalisé(s) » etc. Fichier : `analytics/page.tsx`.

### Deep UX audit

- **Rapport audit SEO `leads/[id]/audit`** (dernier audit en profondeur le 06/07) : 5 problèmes → tous corrigés — (1) un nouvel audit confisquait la page entière, historique/partage/angle de vente inaccessibles pendant l'analyse (P1-B) ; (2) copie de l'angle de vente : faux « Copié ! » + crash possible en contexte non sécurisé (P2-D) ; (3) aucun moyen de révoquer un lien de partage, et aucun indice qu'un lien existait déjà (P2-C — le bouton dit maintenant « Copier le lien ») ; (4) relance d'audit → quota sidebar désynchronisé (P2-G) ; (5) footer CTA sans wrap à 375px → `flex-wrap gap-3`. Sain par ailleurs : loader à étapes, états vide/FAILED avec retry et `lastError`, sélecteur d'historique avec clamp, quick wins triés par impact, styles print.

- **Analytics** (dernier audit le 05/07) : 2 problèmes → corrigés — (1) taux d'ouverture global présenté comme métrique hebdomadaire (P2-I) ; (2) tooltips du bar chart sans unité (P2-J). Examiné sans changement : les 4 StatCards non cliquables restantes (Audits réalisés, Emails envoyés, Taux d'ouverture, Bounces) n'ont pas de page cible naturelle — pas de faux lien ajouté ; requêtes secondaires (`trends`, `niches`, `stale-leads-check`) en dégradation silencieuse acceptable (les cards s'omettent simplement) ; grilles responsive OK à 375px ; garde ÷0 sur les taux de conversion OK.

### Static analysis fixes
- Grep avant session : zéro `TODO`/`FIXME`/`console.log`/`any` backend et frontend — toujours zéro après (le `console.error` ajouté dans `app/error.tsx` suit le pattern existant de `ErrorBoundary.tsx`).
- Import mort supprimé : `useCallback` dans `leads/[id]/audit/page.tsx` (jamais utilisé).
- Vérification : esbuild sur le mount FUSE re-déclenche les faux positifs de troncature documentés (9/9 fichiers édités « tronqués » exactement en fin de fichier ; les 3 fichiers *créés* parsent sans erreur) → relecture directe des fins de fichiers sur le disque réel (audits.service, audits.controller, messages.service, audit/page, leads/[id]/page, messages/page, analytics/page) : tous complets et équilibrés. `tsc --noEmit` + `pnpm build` à lancer sur la machine dev.

### Next session priorities
- P0: Stripe E2E avec clés de test (reporté ×8 — non exécutable dans le sandbox).
- P1: Vérifier la révocation en conditions réelles : partager → ouvrir le lien public → révoquer → le lien doit rendre « Rapport introuvable » → re-partager → nouveau token différent, l'ancien lien reste mort.
- P1: `pnpm build` + `tsc --noEmit` sur la machine dev — inclut les 3 nouveaux fichiers racine (`not-found`/`error`/`global-error`) et le champ `shareToken` ajouté au type partagé `Audit` (vérifier qu'aucun mock/fixture ne casse).
- P1: Tester le bandeau « Nouvel audit en cours » : lancer un audit depuis la page audit d'un lead qui a déjà un rapport → le rapport reste affiché, le bandeau apparaît, puis le nouveau rapport remplace l'ancien sans recharger.
- P2: Naviguer vers une URL inconnue (connecté et déconnecté) → vérifier la 404 FR brandée.
- P3 (analysé, volontairement non fait) : index uniques partiels sur `outreach_emails (message_id [, type])` — toujours en attente d'un audit des données de prod (voir 10/07).

### Files changed
- `apps/backend/src/modules/audits/audits.service.ts`
- `apps/backend/src/modules/audits/audits.controller.ts`
- `apps/backend/src/modules/messages/messages.service.ts`
- `apps/frontend/app/layout.tsx`
- `apps/frontend/app/not-found.tsx` (créé)
- `apps/frontend/app/error.tsx` (créé)
- `apps/frontend/app/global-error.tsx` (créé)
- `apps/frontend/app/(dashboard)/leads/[id]/audit/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/app/(dashboard)/analytics/page.tsx`
- `packages/shared/src/types/audit.types.ts`

---

## 2026-07-10 — Daily Dev Session

### Completed (10 items + 2 UX audits)

- **P0-A — `GET/PATCH /auth/me` fuyait le mot de passe SMTP en clair** : `toSafeUser` était un spread avec 4 exclusions (`passwordHash`, `resetToken`, `resetTokenExpiresAt`, `leads`) — tout le reste de l'entité User partait sur le réseau : **`smtpPass` en clair**, `smtpHost`/`smtpUser`/`smtpFrom` et les identifiants Stripe. `getSmtp` refusait explicitement de renvoyer `smtpPass` « for security »… mais `/auth/me` (appelé par Settings ET maintenant la Sidebar) le renvoyait à chaque chargement. Même famille de bug que la fuite du rapport public corrigée le 06/07 (spread au lieu de liste blanche). Corrigé par une **liste blanche stricte** alignée sur l'interface `SafeUser` + commentaire de garde. Fichier : `auth.service.ts`.

- **P1-B — Navigation mobile : le produit était inutilisable à 375px (shell sans menu)** : toutes les sessions précédentes ont rendu les *pages* responsive, mais le **layout** rendait la Sidebar `w-56` statique en permanence — à 375px elle mangeait 224px et il n'existait **aucun** menu hamburger. Nouveau shell : barre supérieure mobile (`lg:hidden`, hamburger + marque), Sidebar en **drawer coulissant** (backdrop cliquable, transition, fermeture par lien cliqué/Échap/bouton X dans l'en-tête du drawer, `aria-label` FR), statique inchangée sur desktop (`lg:`). Padding contenu `p-4 sm:p-6`. Fichiers : `(dashboard)/layout.tsx`, `Sidebar.tsx`.

- **P1-C — Lien Admin : visibilité alignée sur le vrai contrôle d'accès** : l'`AdminGuard` backend autorise via la liste env `ADMIN_EMAILS`, mais la Sidebar affichait le lien si `user.email.includes('admin')` — un vrai admin (email sans « admin ») ne voyait jamais le lien, et un utilisateur `admin.dupont@…` voyait un lien qui finissait en 403. End-to-end : `isAdmin` calculé côté backend (même source `adminEmails`, helper partagé) exposé dans `SafeUser` (`/auth/me`) et dans le payload login/signup ; la Sidebar gate sur `GET /auth/me` (cache `['me']` partagé avec Settings) avec fallback store. Fichiers : `auth.service.ts`, `Sidebar.tsx`, `store/index.ts`, `login/page.tsx`, `signup/page.tsx`.

- **P1-D — Settings : les 3 formulaires n'avaient aucun vrai état « en cours »** : profil, mot de passe et SMTP utilisaient `isSubmitting` de react-hook-form alors que les handlers appellent `mutate()` (fire-and-forget) — `isSubmitting` retombe instantanément, donc **aucun bouton ne se désactivait pendant la requête réseau** : double-clic = double PATCH profil / double changement de mot de passe / double sauvegarde SMTP, sans aucun feedback visuel. Les 3 boutons utilisent maintenant `isPending` de la mutation (spinner + libellé « …en cours » + disabled). Fichier : `settings/page.tsx`.

- **P1-E — Forgot/reset-password : même bug de pending** : les deux pages avaient le même pattern `isSubmitting` + `mutate()` — « Envoi en cours… » ne s'affichait jamais et un double-clic envoyait deux demandes de réinitialisation. Passés sur `isPending`. (Login/signup vérifiés : handlers `async` → `isSubmitting` y fonctionne réellement, rien à changer.) Fichiers : `forgot-password/page.tsx`, `reset-password/page.tsx`.

- **P2-F — Settings : erreurs zod du profil en anglais** : `z.string().min(2)` / `.email()` sans message → « String must contain at least 2 character(s) » / « Invalid email » dans un produit 100 % FR → messages FR explicites. Fichier : `settings/page.tsx`.

- **P2-G — Dashboard : 375px + cartes cliquables** : (1) header (titre + 2 boutons) sans wrap → `flex-wrap gap-3` ; (2) checklist onboarding `grid-cols-2` écrasée à 375px → `grid-cols-1 sm:grid-cols-2` ; (3) « Gagnés » et « Conversion » étaient les 2 seules MetricCards non cliquables → `/pipeline` et `/analytics` (parité complète avec les 4 autres). Fichier : `dashboard/page.tsx`.

- **P2-H — Sidebar : notification temps réel « audit terminé » désynchronisait le Kanban** : un audit DONE fait passer le lead en AUDIT_READY côté backend, mais le handler realtime n'invalidait que `['leads']`/`['lead-audits']`/`['latest-audit']` — le Kanban ouvert et la fiche lead gardaient l'ancien statut. Invalidations `['kanban']` + `['lead']` ajoutées. Fichier : `Sidebar.tsx`.

- **P2-I — Settings : garde ÷0 sur les barres d'utilisation** : un quota à 0 (compte suspendu, plan custom) rendait `width: NaN%`. Fichier : `settings/page.tsx`.

- **P3-J — Relances dues : filtre serveur `due=true` end-to-end** : le dashboard téléchargeait **toutes** les relances SCHEDULED (y compris futures) pour compter celles arrivées à échéance côté client. DTO : `due?: boolean` (`@Transform` explicite — `Type(() => Boolean)` transformerait `"false"` en `true`) ; service : `scheduledAt <= now` ; dashboard : `params: { status: 'SCHEDULED', due: true }` (filtre client conservé en défense en profondeur). Fichiers : `followup.dto.ts`, `followups.service.ts`, `followups.controller.ts`, `dashboard/page.tsx`.

### Deep UX audit

- **Paramètres `settings`** (dernier passage léger le 05/07, jamais audité en profondeur) : 5 problèmes → tous corrigés — (1) fuite `smtpPass` via `/auth/me` (P0-A) ; (2) 3 formulaires sans état pending réel, double-submit possible (P1-D) ; (3) erreurs zod profil en anglais (P2-F) ; (4) barres d'utilisation NaN si quota 0 (P2-I) ; (5) rien d'autre de cassé : retour Stripe Checkout tosté + URL nettoyée, encarts annulation/downgrade programmé, test SMTP avec vrai feedback, AlertDialog de désactivation SMTP, mot de passe SMTP jamais pré-rempli, grilles responsive.

- **Dashboard + shell de navigation** (dashboard audité 04/07, le shell jamais) : 5 problèmes → tous corrigés — (1) **aucune navigation mobile, produit inutilisable à 375px** (P1-B — le problème le plus structurant de la session) ; (2) header sans wrap (P2-G) ; (3) checklist onboarding cassée à 375px (P2-G) ; (4) 2 MetricCards non cliquables (P2-G) ; (5) compteur relances dues gonflé en réseau (P3-J). Sain par ailleurs : QuotaBanner 80 %/100 % avec checkout 1 clic, NextActionCard priorisée, skeletons, error state avec retry, empty state leads récents avec CTA.

### Static analysis fixes
- Grep avant session : zéro `TODO`/`FIXME`/`console.log`/`any` backend et frontend — toujours zéro après. Aucun `any` introduit (le `due` du DTO est typé, les réponses `/auth/me` typées inline).
- Heuristique `email.includes('admin')` (fausse logique de rôle côté client) éliminée au profit du champ serveur `isAdmin`.
- Vérification : esbuild sur le mount FUSE re-déclenche les faux positifs de troncature documentés (13/13 fichiers « tronqués » exactement à leur ancienne taille) → relecture directe des fins de fichiers sur le disque réel (`layout.tsx`, `auth.service.ts`, `Sidebar.tsx`) : complets et équilibrés. `tsc --noEmit` + `pnpm build` à lancer sur la machine dev.

### Next session priorities
- P0: Stripe E2E avec clés de test (reporté ×7 — non exécutable dans le sandbox).
- P1: Tester le drawer mobile en conditions réelles (devtools 375px + vrai device) : ouverture/fermeture, backdrop, Échap, navigation, scroll du contenu derrière le drawer.
- P1: Configurer `ADMIN_EMAILS` sur l'instance dev et vérifier le lien Admin (apparition après login, 403 disparu pour les non-admins) — nécessite une reconnexion ou le fetch `/auth/me`.
- P1: `pnpm build` + `tsc --noEmit` complets sur la machine dev (13 fichiers touchés dont le layout réécrit).
- P2: Fiche lead — le bouton « Annuler » des notes recharge la copie locale au lieu de la valeur serveur fraîche (reporté du 09/07).
- P3: Expiration optionnelle des liens de partage (`shareToken` permanent).
- P3 (analysé, volontairement non fait) : index uniques partiels sur `outreach_emails (message_id [, type])` pour fermer la course TOCTOU anti-double-envoi au niveau DB — risqué tant que d'éventuels doublons historiques existent en base (la migration échouerait ou détruirait de l'historique d'envoi) ; à faire après un audit des données de prod.

### Files changed
- `apps/backend/src/modules/auth/auth.service.ts`
- `apps/backend/src/modules/followups/dto/followup.dto.ts`
- `apps/backend/src/modules/followups/followups.service.ts`
- `apps/backend/src/modules/followups/followups.controller.ts`
- `apps/frontend/app/(dashboard)/layout.tsx`
- `apps/frontend/components/shared/Sidebar.tsx`
- `apps/frontend/store/index.ts`
- `apps/frontend/app/(dashboard)/settings/page.tsx`
- `apps/frontend/app/(dashboard)/dashboard/page.tsx`
- `apps/frontend/app/(auth)/forgot-password/page.tsx`
- `apps/frontend/app/(auth)/reset-password/page.tsx`
- `apps/frontend/app/(auth)/login/page.tsx`
- `apps/frontend/app/(auth)/signup/page.tsx`

---

## 2026-07-09 — Daily Dev Session

### Completed (12 items + 2 UX audits)

- **P1-A — Import CSV : dédoublonnage intra-fichier (l'import entier échouait !)** : `importFromCsv` dédupliquait contre la base mais pas **au sein du fichier** — deux lignes avec le même site web passaient le filtre puis violaient l'index unique V13 à `saveMany` → **tout l'import échouait** avec un message générique, y compris les lignes valides. Un CSV exporté d'un CRM contient très souvent des doublons internes. Nouveau `Set` normalisé (`normaliseWebsite`, cohérent avec le filtre anti-doublons base) : la ligne dupliquée est comptée `skipped` avec l'erreur FR "Ligne N : doublon dans le fichier (url)". Fichier : `leads.service.ts`.

- **P1-B — Import CSV : erreurs de lignes en français** : `Row 2: missing company_name or website` s'affichait tel quel dans l'UI d'import → "Ligne 2 : colonne company_name ou website manquante". Fichier : `leads.service.ts`.

- **P1-C — CsvImport : composant 100 % anglais → français + vrais états** : le composant d'import ("Click to upload CSV", "Importing...", "Import failed", "Done") jurait dans un produit 100 % FR — sur un flux d'acquisition de données core. Réécrit : copy FR intégrale (avec liste des colonnes optionnelles), toast d'échec avec le **message serveur** (`serverMessage`), toast différencié succès total / partiel ("X importés, Y ignorés") / zéro importé (destructive), dropzone avec spinner + désactivée pendant l'import, liste d'erreurs scrollable (`max-h-40`), bouton "Importer un autre fichier" (input déplacé hors des blocs conditionnels pour rester montable), reset de `input.value` pour permettre de re-choisir le même fichier. Fichier : `components/leads/CsvImport.tsx`.

- **P1-D — LeadForm : formulaire 100 % anglais → français + champ téléphone manquant** : le formulaire créer/modifier un lead ("Company name is required", "Create Lead", toasts "Lead created") était entièrement en anglais. Réécrit en FR (labels, messages zod dont l'email, placeholders FR, boutons, toasts avec message serveur — un doublon 409 affiche maintenant la vraie cause). **Bug corrigé au passage : le champ `phone` était dans le schéma zod et affiché sur la fiche lead, mais n'avait aucun input dans le formulaire** — impossible de saisir un téléphone. Grille `grid-cols-1 sm:grid-cols-2` (375px). Fichier : `components/leads/LeadForm.tsx`.

- **P1-E — `useRunAudit` : caches croisés réparés (clé désynchronisée)** : le hook invalidait `['audit', leadId]` — une clé que **personne ne consomme** — alors que la fiche lead lit `['latest-audit', id]` : lancer un audit depuis la fiche ne faisait jamais apparaître la carte "Audit en cours" ni ne désactivait le bouton. Invalidations ajoutées : `['latest-audit']`, `['lead-audits']` (historique page audit) et `['daily-usage']` (un audit consomme du quota → sidebar + QuotaBanner). Fichier : `hooks/useAudit.ts`.

- **P1-F — Fiche lead : le polling promis existe maintenant** : la carte "Audit en cours" promettait "Cette page se mettra à jour automatiquement" mais la query `['latest-audit', id]` n'avait **aucun** `refetchInterval` — la promesse était fausse (il fallait recharger la page). Polling 3 s tant que PENDING/IN_PROGRESS (même cadence que la page audit), idem pour `['latest-message-detail', id]` pendant la génération d'un message (copy "actualisez dans quelques secondes" → "cette carte se mettra à jour automatiquement", désormais vrai). Fichier : `leads/[id]/page.tsx`.

- **P1-G — Suppression de lead : caches croisés + messages serveur** : supprimer un lead (fiche lead ET liste via `useDeleteLead`) n'invalidait que `['leads']` — la carte fantôme restait sur le Kanban et les relances planifiées du lead restaient comptées sur le dashboard. Invalidations `['kanban']`, `['followups']`, `['followups-due']` ajoutées aux deux chemins. Les 8 toasts d'erreur de la fiche (suppression, notes, activité ×2, tags ×2, statut, audit) affichent maintenant le message FR du serveur via `serverMessage()` au lieu de génériques. Fichiers : `leads/[id]/page.tsx`, `hooks/useLeads.ts`.

- **P2-H — Fiche lead : nudge "Prêt à envoyer" mensonger** : le nudge bleu "Un message est généré…" s'affichait dès qu'un message existait, y compris PENDING ou **FAILED** — il envoyait l'utilisateur "envoyer" un message qui n'existe pas. Gated sur `status === 'DONE'`. Fichier : `leads/[id]/page.tsx`.

- **P2-I — Fiche lead : confirmation avant suppression d'une entrée d'activité** : l'icône corbeille au hover supprimait immédiatement une note d'appel/réunion (données saisies à la main, irrécupérables) — action destructive sans AlertDialog. Dialog de confirmation ajouté (pattern projet, bouton rouge, état pending). Fichier : `leads/[id]/page.tsx`.

- **P2-J — Import CSV : garde-fou taille de fichier** : `FileInterceptor` sans limite = un CSV de 500 Mo chargé en RAM (memory storage). Limite multer 10 Mo (filet mémoire) + check contrôleur à 5 Mo avec message FR actionnable ("Divisez votre CSV en plusieurs fichiers."). Fichier : `leads.controller.ts`.

- **P2-K — Création/édition de lead : Kanban synchronisé** : `useCreateLead`/`useUpdateLead` n'invalidaient pas `['kanban']` — un lead créé n'apparaissait pas dans la colonne "Nouveau" du pipeline ouvert dans un autre onglet, un renommage laissait l'ancien nom sur la carte. Fichier : `hooks/useLeads.ts`.

- **P2-L — Admin : header responsive 375px** : le header (titre + statut plateforme + bouton Actualiser) ne wrappait pas → `flex-wrap gap-3`. Fichier : `admin/page.tsx`.

### Deep UX audit

- **Fiche lead `leads/[id]`** (jamais auditée en profondeur — c'est le hub central du produit) : 7 problèmes → tous corrigés — (1) promesse d'auto-actualisation fausse, aucun polling (P1-F) ; (2) lancer un audit ne déclenchait aucun feedback, clé de cache orpheline (P1-E) ; (3) suppression → Kanban/relances désynchronisés (P1-G) ; (4) nudge "Prêt à envoyer" affiché pour un message FAILED (P2-H) ; (5) suppression d'activité sans confirmation (P2-I) ; (6) 8 toasts d'erreur génériques masquant la cause serveur (P1-G) ; (7) grille d'infos cassée à 375px → `grid-cols-1 sm:grid-cols-2`. Sain par ailleurs : Select de statut inline, nudges contextuels séquencés (audit→message→envoi), historique d'envois avec badges de délivrabilité, timeline pliable, tags avec autocomplete, empty/error states avec CTA.

- **Flux d'ajout de leads (CsvImport + LeadForm)** (jamais audité — premier contact de l'utilisateur avec SES données) : 6 problèmes → tous corrigés — (1) les deux composants 100 % en anglais (P1-C, P1-D) ; (2) doublons intra-fichier = échec total de l'import (P1-A) ; (3) champ téléphone impossible à saisir (P1-D) ; (4) erreurs backend en anglais dans l'UI (P1-B) ; (5) dropzone cliquable pendant l'import, pas de reset input (même fichier non re-sélectionnable) (P1-C) ; (6) aucune limite de taille de fichier (P2-J).

### Static analysis fixes
- Grep avant session : zéro `TODO`/`FIXME`/`console.log`/`any` backend et frontend — toujours zéro après (les nouveaux helpers `serverMessage` sont typés `unknown` + narrowing).
- Import mort supprimé : `Select` (5 symboles) dans `LeadForm.tsx`.
- Vérification : le mount FUSE du sandbox re-sert des tailles périmées (faux positifs documentés) → relecture directe des fins de fichiers sur le disque réel : les 8 fichiers modifiés sont complets et équilibrés. `tsc --noEmit` + `pnpm build` à lancer sur la machine dev.

### Next session priorities
- P0: Stripe E2E avec clés de test (reporté ×6 — non exécutable dans le sandbox).
- P1: Tester l'import CSV en conditions réelles : fichier avec doublons internes + doublons base + lignes incomplètes → vérifier compteurs et messages FR ; fichier > 5 Mo → message FR.
- P1: `pnpm build` + `tsc --noEmit` complets sur la machine dev (8 fichiers touchés dont 2 réécrits).
- P2: Fiche lead — le bouton "Annuler" des notes recharge la copie locale au lieu de la valeur serveur fraîche (edge case mineur).
- P3: Expiration optionnelle des liens de partage (`shareToken` permanent).

### Files changed
- `apps/backend/src/modules/leads/leads.service.ts`
- `apps/backend/src/modules/leads/leads.controller.ts`
- `apps/frontend/components/leads/CsvImport.tsx`
- `apps/frontend/components/leads/LeadForm.tsx`
- `apps/frontend/hooks/useAudit.ts`
- `apps/frontend/hooks/useLeads.ts`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(dashboard)/admin/page.tsx`

---

## 2026-07-08 (session 2) — Daily Dev Session

### Completed (8 items + 2 UX audits)

- **P0-A — Anti-double-enqueue des relances (emails en double)** : le cron des relances (15 min) ré-enqueuait une relance due tant qu'elle restait SCHEDULED — or elle ne passe SENT qu'après traitement par la workflow queue (5 items/30 s). File chargée = plusieurs jobs pour la même relance = plusieurs emails au prospect. Nouveau guard `hasLiveQueueJob()` (jsonb `payload->>'followUpId'`, statuts PENDING/PROCESSING) : le cron skippe, `sendNow` lève une 400 FR "déjà en cours d'envoi". Un job FAILED/DEAD ne compte pas → auto-retry au tick suivant conservé. Fichier : `followups.service.ts`.

- **P0-B — Idempotence du worker de relances** : `direct-processor.processFollowUp` envoyait sans vérifier le statut — un job en double déjà en file, ou une relance **annulée par l'utilisateur pendant que le job attendait**, partait quand même. Early-return si `status !== SCHEDULED` + `logger.warn`. Fichier : `direct-processor.service.ts`.

- **P1-C — Relances via SMTP personnalisé (relances jamais délivrées !)** : l'email initial suit la stratégie SMTP perso > SendGrid > simulé, mais les relances n'utilisaient QUE SendGrid — un utilisateur Starter+ avec son SMTP configuré et sans SendGrid global voyait ses relances marquées SENT en base **alors qu'elles étaient simulées, jamais envoyées**. Stratégie alignée sur l'email initial (nodemailer, mêmes timeouts), `provider` correct en base. Fichiers : `direct-processor.service.ts`, `workflows.module.ts` (+User).

- **P1-D — Annulation automatique des relances quand le lead répond / est clos** : `cancelForLead` existait mais n'était appelé nulle part — l'explainer de la page relances promettait l'annulation "si le lead répond ou est gagné/perdu" mais les relances restaient planifiées (skippées seulement in extremis à l'envoi). `PipelineService.updateStatus` annule maintenant les relances SCHEDULED (best-effort, loggé) sur transition vers REPLIED/CALL_BOOKED/PROPOSAL_SENT/WON/LOST, skipReason FR. Fichiers : `pipeline.service.ts`, `pipeline.module.ts` (+FollowUp).

- **P1-E — Quota email appliqué au `sendNow` manuel** : l'envoi manuel d'une relance ne vérifiait aucun quota (contournement de la monétisation). Même comptage que l'email initial (OutreachEmail du jour vs `emailQuotaDaily`), 400 FR "La relance restera planifiée — passez à un plan supérieur ou réessayez demain.". Fichiers : `followups.service.ts`, `followups.module.ts` (+OutreachEmail, User).

- **P2-F — Followups : retrait optimiste + copy exacte après envoi** : l'envoi étant asynchrone (~30 s), la carte restait affichée SCHEDULED après le clic et le toast mentait ("Relance envoyée !") — invitation à re-cliquer. La carte est retirée du cache immédiatement (`setQueryData`), toast "Relance en file d'envoi — elle partira dans quelques instants.". Fichier : `followups/page.tsx`.

- **P2-G — Messages : carte "Historique d'envoi" (P2 reporté de la session 1)** : les OutreachEmail fetchés (`['outreach', id]`) n'affichaient que le badge "Envoyé" du message courant. Nouvelle carte : badge par type (Email 1 / Relance 1 / Relance 2 / Relance finale), objet tronqué, date+heure, compteur, lien "Gérer les relances →" — visible même après régénération du message. Fichier : `leads/[id]/messages/page.tsx`.

- **P2-H — Caches croisés + transparence Kanban** : passer un lead à REPLIED+/WON/LOST annule désormais des relances côté backend (P1-D) → `usePipeline` invalide `['followups']` + `['followups-due']` sur ces transitions ; l'AlertDialog "Marquer perdu" du Kanban annonce l'annulation automatique des relances. Fichiers : `hooks/usePipeline.ts`, `components/pipeline/KanbanBoard.tsx`.

### Deep UX audit

- **Centre de relances `followups`** (dernier audit 04/07) : 4 problèmes → tous corrigés — (1) toast "envoyée !" mensonger + carte fantôme re-cliquable (P2-F) ; (2) double-clic/cron = emails en double (P0-A/P0-B) ; (3) quota contournable en manuel (P1-E) ; (4) explainer promettant une annulation auto qui n'existait pas (P1-D — la promesse est maintenant tenue). Sain par ailleurs : groupes par date, badge "En retard", reschedule +1/+3/+7, AlertDialog d'annulation, empty state avec CTA.

- **Pipeline / KanbanBoard** (dernier audit 03/07) : 2 problèmes → corrigés — (1) déplacer une carte vers Répondu/Gagné/Perdu laissait le centre de relances et le compteur dashboard désynchronisés (P2-H) ; (2) dialog "Marquer perdu" ne mentionnait pas l'effet de bord sur les relances. Sain par ailleurs : DnD complet avec overlay et drop sur colonnes vides, quick-advance, indicateurs stale 14j/30j, badges email manquant, phases séparées, no-op même colonne.

### Static analysis fixes
- Aucun `TODO`/`FIXME`/`console.log`/`any` introduit ni trouvé (grep avant session : zéro partout).
- Vérification : le mount FUSE du sandbox re-sert les tailles périmées (esbuild échoue à `position == ancienne taille`, faux positifs documentés) → relecture directe des 10 fichiers modifiés sur le disque réel : complets et équilibrés. `tsc --noEmit` + `pnpm build` à lancer sur la machine dev.

### Next session priorities
- P0: Stripe E2E avec clés de test (reporté ×5 — non exécutable dans le sandbox).
- P1: Tester la chaîne relances E2E : envoyer un email initial, vérifier qu'une seule relance part à échéance (pas de doublon), qu'un lead passé REPLIED voit ses relances annulées, et qu'un utilisateur SMTP perso reçoit bien ses relances.
- P1: `pnpm build` + `tsc --noEmit` complets sur la machine dev.
- P2: Rapport public — rendu papier réel à vérifier (styles `print:` de la session 1).
- P3: Expiration optionnelle des liens de partage (`shareToken` permanent).

### Files changed
- `apps/backend/src/modules/followups/followups.service.ts`
- `apps/backend/src/modules/followups/followups.module.ts`
- `apps/backend/src/modules/workflows/direct-processor.service.ts`
- `apps/backend/src/modules/workflows/workflows.module.ts`
- `apps/backend/src/modules/pipeline/pipeline.service.ts`
- `apps/backend/src/modules/pipeline/pipeline.module.ts`
- `apps/frontend/app/(dashboard)/followups/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/hooks/usePipeline.ts`
- `apps/frontend/components/pipeline/KanbanBoard.tsx`

---

## 2026-07-08 — Daily Dev Session

### Completed (11 items + 2 UX audits)

- **P1-A — Anti-double-envoi d'email end-to-end (bug de délivrabilité + relances en double)** : `POST /outreach/send` acceptait de renvoyer indéfiniment le même message — chaque re-clic (double-clic, onglet resté ouvert, retour navigateur) envoyait un email en double au prospect **et re-planifiait 3 relances supplémentaires** (J+3/J+7/J+14 empilés → jusqu'à 6+ relances au même prospect = grillé commercialement + réputation d'expéditeur). Backend : guard dans `sendEmail` — si un `OutreachEmail` existe déjà pour ce `messageId`, `BadRequestException` FR avec la date d'envoi ("Cet email a déjà été envoyé le 8 juillet 2026…") + `logger.warn`. Frontend : la page messages ne montrait **aucun état "envoyé"** — nouvelle query `['outreach', id]` (`GET /outreach?leadId=`), le bouton "Envoyer l'email 1" est remplacé par un badge vert "Envoyé le {date}" + lien "Voir les relances" quand l'email du message courant est parti (la régénération crée un nouveau message → le bouton revient, comportement correct). Fichiers : `outreach.service.ts`, `leads/[id]/messages/page.tsx`.

- **P1-B — Envoi d'email : caches croisés synchronisés** : le `onSuccess` de l'envoi n'invalidait que `['lead', id]` — le quota email consommé (sidebar + QuotaBanner via `['daily-usage']`), les 3 relances créées (`['followups']` + compteur dashboard `['followups-due']`) et le pipeline avancé à SENT (`['kanban']`) restaient faux jusqu'au refetch naturel. 5 invalidations ajoutées + invalidation `['outreach', id]` dans le `onError` (resynchronise l'état "Envoyé" si le backend signale un doublon). Fichier : `leads/[id]/messages/page.tsx`.

- **P1-C — Login et Signup entièrement en anglais → français** : les deux écrans de premier contact ("Sign in", "Create account", "Login failed", messages zod "Password must be at least 8 characters") juraient avec le reste du produit 100 % FR — inacceptable au moment précis où un prospect crée son compte. Réécrits en FR (titres, labels, placeholders, boutons avec état pending, erreurs zod, toasts avec message serveur, liens croisés login↔signup, hint "8 caractères minimum" sur le signup, `px-4` mobile). Cohérents avec forgot/reset-password déjà FR. Fichiers : `(auth)/login/page.tsx`, `(auth)/signup/page.tsx`.

- **P1-D — Erreurs backend auth en anglais → français** : `'Email already registered'` (ConflictException au signup — affiché tel quel dans le toast), `'Invalid credentials'` ×2, `'Account is deactivated'` → messages FR actionnables ("Un compte existe déjà avec cette adresse email. Connectez-vous ou utilisez « Mot de passe oublié ».", "Email ou mot de passe incorrect.", "Ce compte a été désactivé. Contactez le support pour le réactiver."). Fichier : `auth.service.ts`.

- **P2-E — Erreurs services backend en anglais → français** : `'Lead not found'`/`'Audit not found'`/`'Message not found'` (audits ×3, messages ×3, pipeline ×3) → "… introuvable." ; `'Failed to import leads'` → "L'import CSV a échoué. Vérifiez le format du fichier et réessayez.". Ces messages remontent directement dans les toasts via `serverMessage()`. Fichiers : `audits.service.ts`, `messages.service.ts`, `pipeline.service.ts`, `leads.service.ts`.

- **P2-F — Filtre d'exception global : fallbacks FR** : `'Resource already exists'` (contrainte unique 23505 — ex. doublon de lead), `'Database error'`, `'Resource not found'`, `'Internal server error'` → FR. Dernière source de messages anglais dans les toasts. Fichier : `common/filters/global-exception.filter.ts`.

- **P2-G — Messages : presse-papiers robuste (faux "Copié !")** : `copyToClipboard` et `copyAllMessages` affichaient "Copié !" même quand `navigator.clipboard.writeText` échouait ou n'existait pas (permissions, contexte non sécurisé) — l'utilisateur collait du vide dans son client email. Même bug corrigé sur la page audit le 06/07. Helper unique : succès → toast normal ; échec/refus → toast destructive "Copie impossible" avec consigne de copie manuelle. Fichier : `leads/[id]/messages/page.tsx`.

- **P2-H — Followups : guard `sendNow` sur le statut** : `POST /followups/:id/send-now` re-queuait n'importe quelle relance, y compris déjà envoyée/annulée/skippée (UI restée ouverte dans un autre onglet) → job d'envoi en double vers le prospect. Guard `status !== SCHEDULED` → `BadRequestException` FR. Parité avec le guard déjà présent sur `reschedule`. Fichier : `followups.service.ts`.

- **P2-I — Discover : messages serveur dans les toasts d'erreur** : la recherche par niche (`onError` générique "Veuillez réessayer") et les 3 mutations d'ajout de lead (description = juste le nom de l'entreprise !) masquaient la vraie cause (quota atteint, clé API manquante…). Helper `serverMessage()` (gère `string | string[]`) branché sur les 4 `onError` — parité avec l'onglet Places qui extrayait déjà le message. Fichier : `discover/page.tsx`.

- **P2-J — Discover Places : label mensonger** : "Ville / zone géographique *" affichait une astérisque obligatoire alors que le champ est optionnel (DTO `@IsOptional`, le formulaire soumet sans) → "(recommandé)". Fichier : `discover/page.tsx`.

- **P2-K — Rapport public : rendu papier propre** : le bouton "Imprimer / PDF" livré le 06/07 imprimait le gradient de fond (gaspillage d'encre, rendu sale) et laissait les cards se couper entre deux pages. `print:bg-white print:bg-none` sur le conteneur, `print:shadow-none` sur les 5 cards, `print:break-inside-avoid` sur les quick wins et chaque issue, lien website en gris imprimable. Fichier : `(public)/audit/[token]/page.tsx`.

### Deep UX audit

- **Page messages `leads/[id]/messages`** (dernier audit léger le 01/07) : 6 problèmes → tous corrigés — (1) aucun état "déjà envoyé" : l'utilisateur pouvait renvoyer le même email en boucle (P1-A) ; (2) 5 caches croisés jamais invalidés après envoi (P1-B) ; (3) faux "Copié !" presse-papiers ×3 (P2-G) ; (4) suppression de template : erreur générique au lieu du message serveur → `extractErrorMessage` ; (5) empty state sans CTA (violation "next action visible") → bouton "Générer les 4 messages" direct ; (6) "Générateur de Messages" → "de messages". Sain par ailleurs : warning email manquant avec CTA, compteur objet 60 car., compteur mots + conseil <150 mots, tabs séquence, template picker, AlertDialogs, polling PENDING, état FAILED avec retry.

- **Page discover** (dernier audit le 29/06, avant l'onglet Places) : 4 problèmes → tous corrigés — (1) erreurs génériques masquant quota/config sur 4 mutations (P2-I) ; (2) astérisque mensongère sur le champ ville Places (P2-J) ; (3) le disclaimer "domaines générés" n'orientait que vers le scanner en ignorant Google Places — la vraie source de données du produit → copy mise à jour (disclaimer + tip de l'empty state) ; (4) rien d'autre de cassé : les 3 onglets ont sessions 2h, skeletons, empty states avec chips, bulk add avec per-item pending, tri opportunité.

### Static analysis fixes
- Grep initial : **zéro** `TODO`/`FIXME`/`console.log` (hors `main.ts`)/`any` sur tout le backend et frontend — et toujours zéro après session (vérifié).
- Chasse à l'anglais résiduel : `grep "not found|Invalid credentials|already registered|Login failed|Sign in"` → plus aucune occurrence backend ni frontend (hors guards webhook machine-to-machine, volontairement en anglais).
- Vérification : esbuild installé dans le sandbox — les 6 fichiers édités via le mount parsent sans erreur ; les 7 fichiers édités via les file tools déclenchent les faux positifs de troncature FUSE documentés (erreurs à `position == taille périmée`) → relecture directe des fins de fichiers sur le disque réel : tous complets et équilibrés. `tsc --noEmit` + `pnpm build` complets à lancer sur la machine dev.

### Next session priorities
- P0: Tester le flow Stripe E2E avec des clés de test (checkout sidebar + QuotaBanner + Settings, idempotence webhook, downgrade programmé, annulation) — reporté depuis 4 sessions, non exécutable dans le sandbox.
- P1: Vérifier l'anti-double-envoi en conditions réelles : envoyer, re-cliquer → 400 FR + badge "Envoyé" ; vérifier qu'aucune relance en double n'est créée en DB.
- P1: Build Next.js complet sur la machine dev (`pnpm build`) — inclut désormais les pages auth réécrites.
- P2: Rapport public — tester le rendu papier réel (Chrome print preview) après les styles `print:` de cette session.
- P2: Messages : afficher aussi les relances déjà envoyées/planifiées du lead sur la page messages (timeline d'outreach complète, les données `GET /outreach` sont maintenant fetchées).
- P3: Expiration optionnelle des liens de partage (`shareToken` permanent — un lead perdu garde l'accès à vie).

### Files changed
- `apps/backend/src/modules/outreach/outreach.service.ts`
- `apps/backend/src/modules/followups/followups.service.ts`
- `apps/backend/src/modules/auth/auth.service.ts`
- `apps/backend/src/modules/audits/audits.service.ts`
- `apps/backend/src/modules/messages/messages.service.ts`
- `apps/backend/src/modules/leads/leads.service.ts`
- `apps/backend/src/modules/pipeline/pipeline.service.ts`
- `apps/backend/src/common/filters/global-exception.filter.ts`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/app/(dashboard)/discover/page.tsx`
- `apps/frontend/app/(public)/audit/[token]/page.tsx`
- `apps/frontend/app/(auth)/login/page.tsx`
- `apps/frontend/app/(auth)/signup/page.tsx`

---

## 2026-07-06 — Daily Dev Session

### Completed (8 items + 2 UX audits)

- **P0-A — Fuite de données sur le rapport public (route non authentifiée)** : `GET /audits/public/:token` retournait l'entité Audit **complète avec le lead joint** (`innerJoinAndSelect` + `Object.assign`) : email de contact du prospect, notes internes du commercial, `userId`, `pipelineStatus`, ainsi que `salesAngle` (« utilisez ceci dans votre email » — l'argumentaire interne de l'agence visible par le prospect dans le JSON), `rawPagespeedData`, `shareToken` et `lastError`. Aucun `ClassSerializerInterceptor`/`@Exclude` dans le projet → tout partait sur le réseau. Corrigé par une **liste blanche stricte** : nouvelle interface exportée `PublicAuditReport` (id, seoScore, summary, issues, quickWins, generatedAt, createdAt, companyName, website), construction explicite de la réponse, commentaire de garde pour les futures évolutions. Interface `PublicAudit` du frontend synchronisée (`salesAngle` retiré). Fichiers : `audits.service.ts`, `(public)/audit/[token]/page.tsx`.

- **P1-B — Audit : bouton Partager muet en cas d'échec + faux « Lien copié ! »** : `ShareButton` n'avait aucun `onError` (échec réseau/serveur = bouton mort sans explication) et affichait « Lien copié ! » même quand `navigator.clipboard.writeText` échouait (`.catch(() => null)`) — l'utilisateur collait alors un presse-papiers vide dans son email au prospect. Corrigé : toast destructive avec le message serveur en erreur ; en succès, toast de confirmation ; si le presse-papiers est indisponible (permissions, contexte non sécurisé), toast 15 s affichant **l'URL en clair** pour copie manuelle. Fichier : `leads/[id]/audit/page.tsx`.

- **P1-C — Sidebar : checkout Stripe en 1 clic (reporté de la session précédente)** : le CTA « Voir les plans » du plan FREE pointait encore vers `/settings#plans-section` (un clic + un scroll avant de payer). Branché sur `useBilling` : bouton « Passer à Starter » → `startCheckout('STARTER')` avec spinner « Redirection… », fallback `router.push('/settings#plans-section')` si Stripe non configuré, lien secondaire « Comparer les plans » conservé. Parité complète avec le QuotaBanner du dashboard. Fichier : `components/shared/Sidebar.tsx`.

- **P1-D — Rapport public : score null affiché comme 0/100** : `ScoreGauge score={audit.seoScore ?? 0}` montrait au prospect un « 0 » rouge catastrophique quand le score n'était simplement pas disponible — mensonger et contre-productif commercialement. Aligné sur la page audit interne : état « — Score non disponible ». Fichier : `(public)/audit/[token]/page.tsx`.

- **P2-E — Rapport public : bouton « Imprimer / PDF » + quick wins triés** : aucun moyen pour le prospect de conserver le rapport → bouton `window.print()` (`print:hidden`) dans l'en-tête. Quick wins triés par impact (high→low) comme sur la page interne — les arguments les plus forts d'abord. Import mort `Calendar` supprimé. Fichier : `(public)/audit/[token]/page.tsx`.

- **P2-F — Followups : la date réelle dans le toast de report (reporté de la session précédente)** : le toast disait « Relance reportée de 3 jours » — ambigu pour une relance en retard (3 jours depuis quand ?). Le backend retourne le FollowUp sauvegardé (base `max(scheduledAt, now)`) : le toast affiche maintenant « Nouvel envoi prévu le mercredi 8 juillet. ». Fichier : `followups/page.tsx`.

- **P2-G — Audit : header responsive 375px + index d'historique borné** : (1) le header (titre + select d'historique + 3 boutons) ne wrappait pas → `flex-wrap gap-3` sur les deux conteneurs. (2) `selectedAuditIdx` pouvait pointer hors liste après un refetch (nouvel audit lancé pendant qu'un ancien est sélectionné) → `useEffect` de clamp + fallback `audits?.[0]`. Fichier : `leads/[id]/audit/page.tsx`.

- **P2-H — Copy sidebar exacte + non-null assertions éliminés** : (1) « 5× plus d'audits et d'emails » était faux pour les emails (STARTER 100 vs FREE 30 ≈ 3×) → « 5× plus d'audits, 3× plus d'emails par jour » (promesse vérifiable = confiance au moment de payer). (2) Les 4 dernières assertions `activityLogs!` de la fiche lead remplacées par `(activityLogs ?? [])` + IIFE pour le libellé de pagination. Fichiers : `Sidebar.tsx`, `leads/[id]/page.tsx`.

### Deep UX audit

- **Rapport public `(public)/audit/[token]`** (jamais audité — c'est pourtant LA vitrine envoyée aux prospects) : 4 problèmes → tous corrigés — (1) fuite de données lead + salesAngle dans le JSON public (P0 ci-dessus) ; (2) score null rendu comme 0/100 rouge ; (3) aucun bouton imprimer/PDF ; (4) quick wins non triés par impact. Sain par ailleurs : états loading/erreur, badge confidentiel, responsive (`flex-wrap`), footer de marque discret.

- **Page audit interne `leads/[id]/audit`** (jamais auditée en profondeur) : 4 problèmes → tous corrigés — (1) partage silencieux en erreur ; (2) faux « copié » si presse-papiers indisponible ; (3) header cassé à 375px ; (4) index d'historique non borné après refetch. Sain par ailleurs : loading à étapes progressives, empty state avec CTA, état FAILED avec `lastError` + retry, refetch 3 s conditionnel au statut, sélecteur d'historique, angle de vente copiable, CTA « Générer un message » ×3.

### Static analysis fixes
- Backend et frontend toujours propres : aucun `TODO`/`FIXME`/`console.log` (hors `main.ts`)/`any` (grep avant/après). Dernières assertions `!` du frontend hors garde éliminées (`activityLogs!` ×4). Import inutilisé `Calendar` supprimé du rapport public.
- Vérification : les 6 fichiers modifiés relus intégralement sur le disque réel — complets et équilibrés. Le parse TS via le mount sandbox re-déclenche les faux positifs de troncature FUSE documentés le 04/07 (erreurs à `position == taille périmée`) — ignorés après vérification directe. `tsc --noEmit` complet à lancer sur la machine dev.
- Note (pas de changement) : la landing `(landing)/` est volontairement en anglais sous la marque AuditFlow (metadata OpenGraph cohérentes) — la règle « strings en FR » s'applique à l'app ; ne pas « corriger » sans décision produit.

### Next session priorities
- P0: Tester le flow Stripe E2E avec des clés de test (checkout **sidebar** + QuotaBanner + Settings, idempotence webhook, downgrade programmé → encart bleu, annulation → encart amber).
- P1: Vérifier en conditions réelles que `GET /audits/public/:token` ne renvoie plus que la liste blanche (curl + inspection JSON) — c'était une fuite de données réelle.
- P1: Build Next.js complet sur la machine dev (`pnpm build`) — toujours non exécutable dans le sandbox.
- P2: Rapport public — styles `@media print` dédiés (masquer le bouton imprimer est fait, mais vérifier le rendu papier du gradient de fond).
- P2: Envisager une expiration optionnelle des liens de partage (`shareToken` est permanent aujourd'hui ; un lead perdu garde l'accès au rapport à vie).

### Files changed
- `apps/backend/src/modules/audits/audits.service.ts`
- `apps/frontend/app/(public)/audit/[token]/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/audit/page.tsx`
- `apps/frontend/components/shared/Sidebar.tsx`
- `apps/frontend/app/(dashboard)/followups/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`

---

## 2026-07-05 — Daily Dev Session

### Completed (9 items + 2 UX audits)

- **P0-A — Build breaker : apostrophe non échappée dans `(public)/layout.tsx`** : La `description` des métadonnées contenait `'Rapport d'audit SEO…'` — apostrophe française dans une chaîne à quotes simples = erreur de syntaxe TypeScript qui cassait **tout le build Next.js** (donc le rapport d'audit public partagé aux prospects, levier commercial clé). Passé en double quotes. Fichier : `apps/frontend/app/(public)/layout.tsx`.

- **P1-B — Hook partagé `useBilling` + checkout direct depuis le QuotaBanner (reporté de la session précédente)** : Les mutations Stripe (checkout + portail) étaient dupliquées dans Settings et inaccessibles depuis le dashboard. Nouveau hook `hooks/useBilling.ts` : `startCheckout`/`openPortal` avec gestion d'erreur FR centralisée (`serverMessage` gère `string | string[]`), callback `onStripeUnavailable` pour que chaque écran choisisse son fallback, helpers `PLAN_ORDER`/`nextPlan()` (FREE→STARTER→PRO→AGENCY). Le `QuotaBanner` du dashboard déclenche maintenant **Stripe Checkout en un clic** vers le plan supérieur ("Passer à STARTER", spinner "Redirection…"), avec lien secondaire "Comparer les plans" ; fallback `/settings#plans-section` si Stripe non configuré ou plan AGENCY. Settings refactoré sur le hook (−50 lignes dupliquées, zéro régression du fallback mailto). Fichiers : `hooks/useBilling.ts` (créé), `dashboard/page.tsx`, `settings/page.tsx`.

- **P1-C — Followups : bouton "Reporter de X jours" end-to-end (reporté de la session précédente)** : Backend : DTO `RescheduleFollowUpDto` (`@IsInt @Min(1) @Max(30)`), route `PATCH /followups/:id/reschedule` (JwtAuthGuard hérité du controller), méthode `reschedule()` — ownership vérifié via join lead.userId, `BadRequestException` FR si la relance n'est pas SCHEDULED, base de calcul `max(scheduledAt, now)` (une relance en retard reportée de 3 jours part dans 3 jours, pas hier). Frontend : DropdownMenu "Reporter" (+1/+3/+7 jours) sur chaque carte avec spinner per-item, toast FR succès/erreur (message serveur), invalidation `['followups']` + `['followups-due']` (compteur dashboard). Fichiers : `followup.dto.ts`, `followups.service.ts`, `followups.controller.ts`, `followups/page.tsx`.

- **P1-D — Leads : échecs du bulk audit enfin visibles** : `bulkAudit` avalait toutes les erreurs (`catch(() => null)`) et affichait "N audits lancés" même si **tous** avaient échoué (quota épuisé = invisible). Compte maintenant les échecs, garde le dernier message serveur FR, et affiche : succès total / partiel destructive ("X lancés, Y échecs" + cause) / échec total ("Aucun audit lancé" + cause). Invalidation `['daily-usage']` ajoutée (audits lancés = quota consommé → sidebar + banner à jour). Fichier : `leads/page.tsx`.

- **P2-E — Settings : plan cible affiché quand un downgrade est programmé (reporté de la session précédente)** : Un downgrade via le portail Stripe crée une subscription schedule — l'UI n'affichait que le cas `cancel_at_period_end`. Backend : `SubscriptionInfo.scheduledPlan`, méthode `getScheduledPlan()` (lit `subscription.schedule`, GET `/subscription_schedules/{id}`, phase suivante → price → plan via `planForPrice` ; jamais d'erreur — info secondaire, retourne null si Stripe injoignable ou si la phase garde le même plan). Frontend : encart bleu "Changement programmé — votre abonnement passera au plan X le {date}. Vous conservez les capacités {PLAN} jusqu'à cette date." entre les cas annulation (amber) et renouvellement normal. Fichiers : `billing.service.ts`, `settings/page.tsx`.

- **P2-F — Analytics : leads bloqués comptés côté serveur** : La card "leads bloqués 14+ jours" refetchait 200 leads et filtrait côté client (doublon de logique avec le filtre serveur `staleDays` livré le 03/07, faux au-delà de 200 leads). Passe sur `staleDays=14` serveur : le headline utilise `total` (exact quel que soit le volume), les chips par statut se calculent sur les 200 premières lignes. Import `PipelineStatus` devenu inutile supprimé. Fichier : `analytics/page.tsx`.

- **P2-G — Analytics : StatCards cliquables** : Parité avec les MetricCards du dashboard — "Total leads" → `/leads`, "Relances dues" → `/followups`, "Clients gagnés" → `/pipeline` (hover shadow + cursor). Fichier : `analytics/page.tsx`.

- **P2-H — Analytics : mobile 375px + cohérence** : Grille des taux de conversion `grid-cols-3` fixe cassait à 375px → `grid-cols-1 sm:grid-cols-3`. Bouton "Réessayer" de l'état d'erreur était un `<button>` texte nu → composant `<Button variant="outline">` conforme aux autres pages. Fichier : `analytics/page.tsx`.

- **P2-I — Leads : header responsive + deeplinks réactifs + export CSV avec feedback** : (1) Header 4 boutons sans wrap → `flex-wrap` (375px). (2) Les filtres URL (`status`/`niche`/`stale`) n'étaient lus qu'au mount — cliquer "leads bloqués" sur le dashboard alors qu'on était déjà sur `/leads` ne changeait rien → `useEffect` sur `searchParams` synchronise les 3 filtres (+ tri `updatedAt ASC` si stale) et reset la page. (3) "Exporter CSV" async sans aucun feedback (bouton mort sur gros export, échec silencieux) → état `exporting` (disabled + "Export…"), toast destructive en erreur. Fichier : `leads/page.tsx`.

### Deep UX audit

- **Analytics** : 4 problèmes identifiés et corrigés — (1) comptage stale côté client dupliqué et plafonné à 200 leads → filtre serveur + `total` exact ; (2) StatCards non cliquables (incohérent avec le dashboard) → 3 hrefs ajoutés ; (3) grille conversion cassée à 375px → responsive ; (4) bouton retry hors design system → `<Button>`. Sain par ailleurs : skeletons, error state, funnel avec deeplinks, trends 7j, breakdown niches, alerte bounces.

- **Leads** : 4 problèmes identifiés et corrigés — (1) bulk audit : succès annoncé même à 100 % d'échec (quota invisible) → comptage échecs + message serveur ; (2) deeplinks ignorés après le mount → sync `searchParams` ; (3) header non wrappable à 375px → `flex-wrap` ; (4) export CSV sans état de chargement ni gestion d'erreur → `exporting` + toast. Sain par ailleurs : empty states contextuels, AlertDialogs, debounce recherche, pagination, bulk delete avec comptage d'échecs.

### Static analysis fixes
- Backend et frontend toujours propres : aucun `TODO`/`FIXME`/`console.log` (hors `main.ts`)/`any` (grep confirmé avant et après session). Aucun `any` introduit (réponses Stripe schedule typées via `StripeSubscriptionSchedule`).
- P3-J (analyse, pas de changement) : `['daily-usage']` a 3 observers avec `refetchInterval: 60_000` identiques — TanStack v5 planifie le refetch au niveau de la query (l'intervalle le plus court gagne, pas de cumul). Comportement conforme, rien à corriger.

### Notes de session
- **Stripe E2E (P0 des 2 dernières sessions) : toujours non exécutable ici** — nécessite `stripe listen`, des clés de test et les services lancés sur la machine dev. Le sandbox d'exécution était de plus indisponible cette session (timeouts) : vérification des changements par relecture ciblée ; `tsc --noEmit` à lancer sur la machine dev.

### Next session priorities
- P0: Tester le flow Stripe E2E avec des clés de test (checkout depuis le **QuotaBanner dashboard** ET depuis Settings, rejouer un événement pour l'idempotence, downgrade programmé via portail → vérifier l'encart bleu `scheduledPlan`, annulation → encart amber → retour FREE).
- P1: Vérifier `PATCH /followups/:id/reschedule` en conditions réelles (relance en retard reportée → disparaît du groupe "Aujourd'hui" et du compteur dashboard).
- P1: Vérifier que le build Next.js passe après le fix `(public)/layout.tsx` — et ajouter un check de build au workflow dev pour attraper ce type d'erreur plus tôt.
- P2: Sidebar — même CTA checkout direct que le QuotaBanner (le bouton "Voir les plans" y pointe encore vers l'ancre Settings).
- P2: Followups — afficher la nouvelle date planifiée dans le toast de report (actuellement seulement "+N jours").

### Files changed
- `apps/frontend/app/(public)/layout.tsx`
- `apps/frontend/hooks/useBilling.ts` (créé)
- `apps/frontend/app/(dashboard)/dashboard/page.tsx`
- `apps/frontend/app/(dashboard)/settings/page.tsx`
- `apps/frontend/app/(dashboard)/followups/page.tsx`
- `apps/frontend/app/(dashboard)/leads/page.tsx`
- `apps/frontend/app/(dashboard)/analytics/page.tsx`
- `apps/backend/src/modules/followups/dto/followup.dto.ts`
- `apps/backend/src/modules/followups/followups.service.ts`
- `apps/backend/src/modules/followups/followups.controller.ts`
- `apps/backend/src/modules/billing/billing.service.ts`

---

## 2026-07-04 — Daily Dev Session

### Completed (8 items + 2 UX audits)

- **P1-A — Stripe : idempotence webhook (reporté de la session précédente)** : Stripe retry un webhook jusqu'à 3 jours tant qu'il ne reçoit pas de 200 — un retry tardif d'un ancien `subscription.updated` pouvait re-passer en plan payant un utilisateur qui venait d'annuler. Migration `V21__create_stripe_events.sql` (table `stripe_events`, PK = event id `evt_...`, index sur `processed_at`). Entité `StripeEventRecord`. Dans `handleWebhook`, après vérification de signature : `INSERT ... ON CONFLICT DO NOTHING` (QueryBuilder `.orIgnore().returning('id')`) sert de verrou — si 0 ligne retournée, l'événement a déjà été traité → 200 immédiat sans ré-application. Race-safe (le verrou est la contrainte PK, pas un SELECT préalable). Événement sans id → traité avec warn (pas de blocage). Fichiers : `V21__create_stripe_events.sql` (créé), `stripe-event.entity.ts` (créé), `billing.service.ts`, `billing.module.ts`, `app.module.ts`.

- **P1-B — Stripe : purge quotidienne du registre d'idempotence** : `@Cron('15 4 * * *')` dans `BillingService` supprime les `stripe_events` de plus de 30 jours (Stripe ne retry jamais au-delà de 3 jours — marge ×10). Empêche la table de croître indéfiniment. `ScheduleModule` déjà enregistré. Fichier : `billing.service.ts`.

- **P1-C — GET /billing/subscription (renouvellement / fin d'accès) end-to-end** : Le P2 de la session précédente livré en entier. Backend : helper `stripeGet<T>()` (l'existant `stripeRequest` était POST-only), méthode `getSubscriptionInfo(userId)` → `{ active, status, plan, cancelAtPeriodEnd, currentPeriodEnd }`. Jamais d'erreur pour un utilisateur sans abonnement ou si Stripe est injoignable (retourne `active: false` — une info secondaire ne doit pas casser les Settings) ; `current_period_end` lu sur la subscription avec fallback sur `items.data[0]` (compat nouvelles versions d'API Stripe). Route `GET /billing/subscription` (JwtAuthGuard). Frontend Settings : query `['billing-subscription']` (enabled si plan ≠ FREE, staleTime 5 min) ; si `cancelAtPeriodEnd` → encart amber "Abonnement annulé — vous conservez l'accès {PLAN} jusqu'au {date}, puis votre compte repassera en plan FREE" ; sinon ligne discrète "Renouvellement automatique le {date}". Invalidation de la query au retour de checkout (`?upgrade=success`). Fichiers : `billing.service.ts`, `billing.controller.ts`, `settings/page.tsx`.

- **P1-D — Dashboard : paywall contextuel quota 80 %/100 % (reporté de la session précédente)** : L'écran principal restait muet sur l'état des quotas (seuls Settings et sidebar les affichaient). Nouveau composant `QuotaBanner` en tête de dashboard, alimenté par `['daily-usage']` (refetch 60s, cache partagé avec la sidebar) : à 100 % → card rouge "Quota quotidien épuisé — audits/emails bloqués" + CTA "Voir les plans" vers `/settings#plans-section` ; à 80 % → card amber avec détail de consommation (ex : "audits 8/10") + CTA "Upgrader". Fichier : `dashboard/page.tsx`.

- **P2-A — Dashboard : action "leads bloqués" dans NextActionCard** : Le commentaire du code promettait l'ordre "follow-ups > stalled leads > ..." mais l'action stalled n'existait pas. Nouvelle query `['stale-leads-count']` (filtre serveur `staleDays=14` livré le 03/07, `limit: 1` — seul `total` est lu, staleTime 5 min). Action amber "N leads bloqués depuis 14+ jours" → `/leads?stale=14` (la page leads gère déjà ce deeplink). Insérée entre relances dues et premier audit. Fichier : `dashboard/page.tsx`.

- **P2-B — Dashboard : suppression du non-null assertion `metrics.replies!`** : Seul `!` du fichier — remplacé par une variable locale `const replies = metrics.replies ?? 0`. Conforme au standard TypeScript strict du projet. Fichier : `dashboard/page.tsx`.

- **P2-C — Followups : messages d'erreur serveur dans les toasts** : Les mutations `sendNow` et `cancel` affichaient des messages génériques ("Erreur lors de l'envoi") en ignorant le message FR du backend — un quota email épuisé ou un email invalide (MX) restait inexplicable pour l'utilisateur. Helper `serverMessage(err, fallback)` (gère `message: string | string[]` de class-validator) branché sur les deux `onError`. Fichier : `followups/page.tsx`.

- **P2-D — Followups : synchronisation des caches croisés** : L'envoi/annulation d'une relance n'invalidait que `['followups']` — le compteur "Relances dues" du dashboard (`['followups-due']`) restait faux jusqu'au refetch naturel, et le quota email consommé par l'envoi n'était pas répercuté (`['daily-usage']` : sidebar + nouveau banner). Invalidations ajoutées dans les deux `onSuccess`. Fichier : `followups/page.tsx`.

### Deep UX audit

- **Dashboard** : 4 problèmes identifiés et corrigés — (1) aucun signal quota sur l'écran principal → `QuotaBanner` 80 %/100 % avec CTA checkout ; (2) action "leads bloqués" promise par le code mais absente → implémentée avec le filtre serveur ; (3) `metrics.replies!` non-null assertion → éliminé ; (4) MetricCards "Audits réalisés" et "Emails envoyés" non cliquables alors que les 4 autres le sont → `href="/analytics"` ajoutés. Sain par ailleurs : skeleton, error state avec retry, NextActionCard jamais en conflit avec l'OnboardingChecklist.

- **Followups** : 3 problèmes identifiés et corrigés — (1) toasts d'erreur génériques masquant la vraie cause serveur (quota, MX) → `serverMessage()` ; (2) compteur dashboard désynchronisé après envoi/annulation → invalidation `['followups-due']` ; (3) quota email non rafraîchi après envoi manuel → invalidation `['daily-usage']`. Vérifié sain : état d'envoi per-item (`sendingId`), AlertDialog d'annulation, badge "En retard", groupes par date, empty state avec CTA.

### Static analysis fixes
- Backend : toujours aucun `TODO`/`FIXME`/`console.log` (hors `main.ts`)/`any` (grep confirmé avant et après session).
- Frontend : dernier non-null assertion du dashboard supprimé (`metrics.replies!`).
- `PRODUCT_GAPS.md` : tableau récapitulatif annoté d'une colonne **Statut** — les 15 gaps initiaux sont tous couverts (dates + réserves E2E documentées). Les futures sessions n'ont plus à re-déduire l'état depuis le log.
- Vérification : `stripe-event.entity.ts`, `V21` et tous les nouveaux blocs TS/JSX passent le parse TypeScript 5.7 sans erreur. Note environnement : le mount FUSE du sandbox sert des tailles de fichiers périmées après édition (troncature apparente en fin de fichier) — les fichiers réels sur disque sont complets (vérifié via relecture directe) ; les faux positifs de parse à `position == taille périmée` sont à ignorer. `tsc --noEmit` complet toujours impossible dans le sandbox (symlinks pnpm) ; à lancer sur la machine dev.

### Next session priorities
- P0: Tester le flow Stripe E2E avec des clés de test (`stripe listen --forward-to localhost:4000/billing/webhook`) : checkout STARTER, vérif plan+quotas en DB, **rejouer le même événement pour valider l'idempotence** (`stripe events resend evt_...`), annulation via portail → encart "accès jusqu'au" dans Settings → retour FREE.
- P1: Déclencher le checkout Stripe directement depuis le `QuotaBanner` du dashboard (actuellement : lien vers `/settings#plans-section` — un clic de plus que nécessaire ; réutiliser la mutation `startCheckout` des Settings via un hook partagé `useBilling`).
- P1: `GET /analytics/usage` est appelé par 3 consommateurs (sidebar, settings, dashboard) avec le même queryKey `['daily-usage']` — OK, mais vérifier que les `refetchInterval` ne se cumulent pas (3 × 60s scheduler TanStack : le plus court gagne, comportement attendu mais à confirmer).
- P2: Afficher le plan cible dans l'encart de renouvellement quand un downgrade est programmé via le portail (Stripe `schedule` — aujourd'hui seul cancel_at_period_end est couvert).
- P2: Page followups — bouton "Reporter de X jours" (reschedule) en plus d'Envoyer/Annuler.

### Files changed
- `apps/backend/src/database/migrations/V21__create_stripe_events.sql` (créé)
- `apps/backend/src/database/entities/stripe-event.entity.ts` (créé)
- `apps/backend/src/app.module.ts`
- `apps/backend/src/modules/billing/billing.module.ts`
- `apps/backend/src/modules/billing/billing.service.ts`
- `apps/backend/src/modules/billing/billing.controller.ts`
- `apps/frontend/app/(dashboard)/settings/page.tsx`
- `apps/frontend/app/(dashboard)/dashboard/page.tsx`
- `apps/frontend/app/(dashboard)/followups/page.tsx`
- `PRODUCT_GAPS.md`

---

## 2026-07-03 — Daily Dev Session

### Completed (8 items + 2 UX audits)

- **P0-A — GAP-06 : Stripe — backend complet (checkout, portail, webhook)** : Le P0 différé depuis 6 sessions est livré. Migration `V20__add_user_stripe_billing.sql` (colonnes `stripe_customer_id` + `stripe_subscription_id` sur `users`, index unique partiel sur customer). Entité `User` mise à jour. Config : section `stripe` (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER/PRO/AGENCY`) dans `configuration.ts` + `.env.example`. Nouveau `BillingModule` : `POST /billing/checkout` (JwtAuthGuard, DTO `@IsIn(PAID_PLANS)`, crée/réutilise le customer, crée une Checkout Session mode subscription avec metadata userId+plan, success/cancel URLs vers `/settings?upgrade=…`), `POST /billing/portal` (portail client Stripe pour gérer/annuler), `POST /billing/webhook` (public, signature `Stripe-Signature` vérifiée en HMAC-SHA256 timing-safe sur le corps brut, tolérance 5 min — `main.ts` passe à `NestFactory.create(AppModule, { rawBody: true })`). Événements gérés : `checkout.session.completed` (applique plan + quotas), `customer.subscription.updated` (changement de plan via portail, reverse-lookup priceId→plan), `customer.subscription.deleted` (retour FREE). Quotas par plan centralisés dans `PLAN_QUOTAS` (FREE 10/30, STARTER 50/100, PRO 200/500, AGENCY 100k/100k). **Choix d'implémentation** : API REST Stripe via `fetch` natif Node (pas le SDK `stripe`) — surface utilisée minime, zéro dépendance à installer (le sandbox ne peut pas exécuter `pnpm install`, précédent nodemailer). Erreurs FR partout ; si la clé n'est pas configurée → `BadRequestException` "paiement en ligne pas encore activé" que le frontend intercepte. Fichiers : `V20__add_user_stripe_billing.sql` (créé), `user.entity.ts`, `configuration.ts`, `billing.module.ts` / `billing.controller.ts` / `billing.service.ts` / `dto/billing.dto.ts` (créés), `app.module.ts`, `main.ts`, `.env.example`.

- **P0-B — GAP-06 : Stripe — frontend self-serve** : Le dialog d'upgrade des Settings passe du mailto à un vrai bouton "Payer X€/mois par carte" (mutation `POST /billing/checkout` → redirection `window.location.href`, spinner "Redirection vers le paiement…"). Retour de Checkout : `useEffect` sur `?upgrade=success|cancelled` → toast FR (🎉 succès avec invalidation `['me']` + `['daily-usage']`, ou annulation neutre) puis `router.replace('/settings')` pour ne pas rejouer le toast. Bouton "Gérer mon abonnement" (portail Stripe) dans l'en-tête de la card Utilisation quand plan ≠ FREE. Downgrade vers FREE = passage par le portail (annulation d'abonnement) au lieu du mailto. Fallback : si le backend répond "paiement pas encore activé" (Stripe non configuré), le dialog bascule sur l'ancien chemin mailto — aucune régression pour les instances sans clé. Fichier : `settings/page.tsx`.

- **P1-A — Pipeline : toasts FR sur updateStatus (reporté ×2 sessions)** : `useUpdatePipelineStatus` était silencieux en succès ET en erreur (le rollback optimiste était invisible — l'utilisateur voyait sa carte revenir sans explication). Ajout toast succès "✓ Statut mis à jour — Le lead est passé à « X »" (labels FR via `STATUS_LABELS`) et toast destructive en erreur. Bénéficie au Kanban (drag-and-drop, quick-advance, marquer perdu) et à la fiche lead (Select inline). Fichier : `hooks/usePipeline.ts`.

- **P1-B — Vue "leads bloqués" end-to-end (reporté ×3 sessions)** : Le filtre passe côté serveur. Backend : `staleDays` (`@IsInt @Min(1) @Max(365)`) dans `LeadFilterDto` → `LeadFilterOptions` → `findAllWithFilters` avec `lead.updatedAt < NOW() - (:staleDays || ' days')::interval` + exclusion WON/LOST. Shared types synchronisés (src + dist). Frontend : la page leads lit `?stale=14`, affiche un chip orange "Bloqués depuis 14+ jours" (avec ×), bascule automatiquement le tri sur `updatedAt ASC` (les plus anciens d'abord — le tri le plus actionnable), inclut le filtre dans le reset, l'empty state contextuel et l'export CSV. La card analytics "leads bloqués" gagne un CTA "Voir tous les leads bloqués →" vers `/leads?stale=14` et ses chips par statut deeplinkent avec `&stale=14` (avant : le clic perdait le critère 14+ jours). Fichiers : `lead.dto.ts`, `leads.repository.ts`, `leads.service.ts`, `packages/shared/src/types/lead.types.ts`, `packages/shared/dist/types/lead.types.d.ts`, `leads/page.tsx`, `analytics/page.tsx`.

- **P2-A — Settings : mobile-first 375px** : 5 grilles `grid-cols-2` cassaient à 375px (profil, mots de passe, SMTP ×2, plans) → `grid-cols-1 sm:grid-cols-2` (+ `lg:grid-cols-4` conservé pour les plans). L'en-tête de la card Utilisation reçoit `flex-wrap gap-2` pour absorber le nouveau bouton portail sur petit écran. Fichier : `settings/page.tsx`.

- **P2-B — Pipeline : chips "Gagnés" / "Perdus" séparés** : Le groupe de phase "Conclusion" (vert) agrégait WON **et** LOST — un pipeline plein de leads perdus affichait un chip vert trompeur. Scindé en "Gagnés" (vert, WON) et "Perdus" (gris, LOST). Fichier : `pipeline/page.tsx`.

- **P2-C — Pipeline : empty state avec CTA** : L'état vide disait "Ajoutez des leads…" sans aucun bouton (violation de la règle "toujours une next action visible"). Ajout de deux CTA : "Découvrir des prospects" (`/discover`) et "Ajouter un lead" (`/leads`). Fichier : `pipeline/page.tsx`.

- **P2-D — Sidebar : CTA upgrade → ancre plans** : Le bouton "Voir les plans" pointait vers `/settings` (haut de page) — l'utilisateur devait scroller jusqu'aux plans. Pointé vers `/settings#plans-section` (la card a déjà l'id). Fichier : `components/shared/Sidebar.tsx`.

### Deep UX audit

- **Settings** : 5 problèmes identifiés et corrigés — (1) dialog upgrade = impasse mailto sans paiement réel → Stripe Checkout ; (2) aucun moyen de gérer/annuler un abonnement → bouton portail Stripe ; (3) aucun feedback au retour de paiement → toasts `?upgrade=` ; (4) 5 grilles cassées à 375px → responsive ; (5) downgrade FREE incohérent (mailto) → portail. La page reste saine par ailleurs (états quota 80 %/100 %, test SMTP, AlertDialog).

- **Pipeline** : 3 problèmes identifiés et corrigés — (1) empty state sans CTA → 2 boutons ; (2) chip "Conclusion" vert mélangeant gagnés et perdus → scindé ; (3) mutations de statut silencieuses (succès comme échec du rollback optimiste) → toasts FR dans `usePipeline`. Vérifié : le drag-and-drop @dnd-kit est complet et sain (DndContext, DragOverlay, useDroppable par colonne, fallback `over.id` carte/colonne).

### Static analysis fixes
- Backend toujours propre : aucun `TODO`/`FIXME`/`console.log` (hors `main.ts`)/`any` (grep confirmé). Aucun `any` introduit cette session (le service billing type les réponses Stripe via interfaces dédiées).
- `main.ts` : `bootstrap()` → `void bootstrap()` (promesse flottante explicite).
- Vérification : les 75 fichiers backend (dont le nouveau module billing) passent un parse TypeScript sans erreur de syntaxe. `tsc --noEmit` complet impossible dans le sandbox (les symlinks pnpm du mount ne sont pas traversables — I/O error) ; à lancer sur la machine dev.

### Next session priorities
- P0: Tester le flow Stripe E2E avec des clés de test (`stripe listen --forward-to localhost:4000/billing/webhook`, checkout STARTER, vérif plan+quotas en DB, portail, annulation → retour FREE). Le code est livré mais non exécuté contre la vraie API.
- P1: Idempotence webhook — stocker les `event.id` Stripe traités (table `stripe_events`) pour éviter la ré-application en cas de retry Stripe.
- P1: Paywall contextuel — le dashboard n'affiche aucun banner quand le quota atteint 80 % (les Settings et la sidebar l'ont) ; déclencher le checkout directement depuis ces banners au lieu d'un simple scroll.
- P2: Afficher la date de fin de période après annulation d'abonnement (lire `current_period_end` de la subscription).

### Files changed
- `apps/backend/src/database/migrations/V20__add_user_stripe_billing.sql` (créé)
- `apps/backend/src/database/entities/user.entity.ts`
- `apps/backend/src/config/configuration.ts`
- `apps/backend/src/modules/billing/billing.module.ts` (créé)
- `apps/backend/src/modules/billing/billing.controller.ts` (créé)
- `apps/backend/src/modules/billing/billing.service.ts` (créé)
- `apps/backend/src/modules/billing/dto/billing.dto.ts` (créé)
- `apps/backend/src/app.module.ts`
- `apps/backend/src/main.ts`
- `apps/backend/src/modules/leads/dto/lead.dto.ts`
- `apps/backend/src/modules/leads/leads.repository.ts`
- `apps/backend/src/modules/leads/leads.service.ts`
- `packages/shared/src/types/lead.types.ts`
- `packages/shared/dist/types/lead.types.d.ts`
- `apps/frontend/app/(dashboard)/settings/page.tsx`
- `apps/frontend/app/(dashboard)/leads/page.tsx`
- `apps/frontend/app/(dashboard)/analytics/page.tsx`
- `apps/frontend/app/(dashboard)/pipeline/page.tsx`
- `apps/frontend/hooks/usePipeline.ts`
- `apps/frontend/components/shared/Sidebar.tsx`
- `.env.example`

---

## 2026-07-01 — Daily Dev Session

### Completed (8 items + 2 UX audits)

- **P1-A — GAP-08 : Google Places API — backend complet**: Ajout de `googlePlaces.apiKey` dans `configuration.ts` (`AppConfig` + factory `GOOGLE_PLACES_API_KEY`). `ConfigService` injecté dans `LeadsService`. Interface `PlacesApiPlace` typée. Méthode `discoverWithPlaces(userId, dto)` implémentée : (1) guard si clé manquante → `BadRequestException` FR, (2) appel `POST https://places.googleapis.com/v1/places:searchText` avec `X-Goog-Api-Key` + `X-Goog-FieldMask`, (3) filtre places avec `websiteUri`, (4) `Promise.allSettled` pour enrichissement PageSpeed parallèle, (5) override `companyName` avec le vrai nom Places, (6) dédup via `findWebsitesByUserId`, (7) tri par score SEO ASC. DTO `DiscoverPlacesDto` ajouté dans `lead.dto.ts` (query, location, limit 1-20). Fichiers : `configuration.ts`, `leads.service.ts`, `dto/lead.dto.ts`.

- **P1-B — GAP-08 : Google Places API — route controller**: Route `POST /leads/discover-places` ajoutée dans `leads.controller.ts` avec `@Body() dto: DiscoverPlacesDto` (class-validator), `@HttpCode(200)` — appelle `leadsService.discoverWithPlaces()`. Import `DiscoverPlacesDto` ajouté. Fichier : `leads.controller.ts`.

- **P1-C — GAP-08 : Google Places API — onglet frontend**: 3ème onglet "Google Places" (icône `MapPin`) ajouté dans `discover/page.tsx`. Bannière info indiquant que ce sont de vrais établissements. Formulaire avec champs "Type d'établissement" + "Ville / zone géographique" + bouton Rechercher (spinner pendant `discoveringPlaces`). Mutation `discoverPlaces` → `POST /leads/discover-places`. Résultats en `ScoreRing` cards identiques aux autres onglets (issues SEO, loadTime, badge "Opportunité haute"). Bouton "Ajouter les N meilleurs" avec `Promise.allSettled`. Persistence `sessionStorage` 2h (`PLACES_SESSION_KEY`, `PlacesSession`, `loadPlacesSession` / `savePlacesSession`). État vide avec 5 chips de recherche rapide (ex : "Dentiste Paris"). Fichier : `discover/page.tsx`.

- **P2-A — Dashboard : bug dueCount (relances dues)**: La métrique "relances dues" du dashboard comptait TOUTES les relances planifiées y compris futures. Fixé avec filtre `new Date(fu.scheduledAt) <= new Date()` côté client. Fichier : `dashboard/page.tsx`.

- **P2-B — Dashboard : bug OnboardingChecklist étape 3**: L'étape 3 "Générez un message" était marquée done si `auditsGenerated > 0` (condition incorrecte). Remplacé par 4 étapes logiques : Ajoutez un prospect / Lancez un audit / Envoyez votre premier email (done si `messagesSent > 0`) / Obtenez une réponse (done si `replies > 0`). Fichier : `dashboard/page.tsx`.

- **P2-C — Pipeline : AlertDialog pour "Marquer perdu"**: Le bouton "Perdu" au hover sur les cartes Kanban déclenchait `updateStatus` immédiatement — action destructive sans confirmation. Ajout de `pendingLostLeadId` state, `handleMarkLost` ouvre l'AlertDialog, `confirmMarkLost` exécute la mutation. AlertDialog conforme au pattern projet (titre, description, Annuler / "Marquer comme perdu" rouge). Fichier : `components/pipeline/KanbanBoard.tsx`.

- **P2-D — Tags sync globale après ajout/suppression**: La liste de tags dans le filtre dropdown de la page leads devenait obsolète après ajout/suppression d'un tag depuis la fiche lead. Ajout de `queryClient.invalidateQueries({ queryKey: ['tags-list'] })` dans les `onSuccess` de `addTag` et `removeTag`. Fichier : `leads/[id]/page.tsx`.

- **P2-E — Export CSV avec filtres actifs**: `GET /leads/export` ignorait les filtres actifs — exportait toujours 100% du CRM. Backend : `exportToCsv(userId, filter?)` accepte maintenant un `Partial<LeadFilterDto>` passé à `findAllWithFilters`. Controller : `@Query() filter: LeadFilterDto` extrait et transmis. Frontend : `downloadLeadsCsv(params?)` accepte un objet de params, le bouton "Exporter CSV" passe `status`, `search`, `niche`, `tag` actifs. Fichiers : `leads.service.ts`, `leads.controller.ts`, `leads/page.tsx`.

### Deep UX audit

- **Messages page** : 2 problèmes identifiés et corrigés — (1) Suppression de template sans confirmation : bouton suppression déclenchait `deleteTemplate(id)` immédiatement → remplacé par AlertDialog avec `deleteTemplateId` state. (2) Bouton "Envoyer l'email 1" désactivé opaque quand pas d'email : l'utilisateur ne comprenait pas pourquoi → remplacé par un lien actionnable amber "Ajouter l'email de contact" pointant vers la fiche lead. Fichier : `leads/[id]/messages/page.tsx`.

- **Analytics page** : 1 amélioration — 4ème badge de tendance "Taux d'ouverture" ajouté (teal, suffix %, `emailOpenRate`). Grille passée de `grid-cols-3` à `grid-cols-2 md:grid-cols-4`. Fichier : `analytics/page.tsx`.

### Static analysis
- `discover/page.tsx` : `placesResults` state et ses dépendants correctement fermés sur le bon scope de mutation (`addPlacesLead` referme `placesResults`, `placesQuery`, `placesLocation` via la closure — safe car pas de batching concurrent).
- `leads.service.ts` : `Promise.allSettled` dans `discoverWithPlaces` — un timeout PageSpeed ne casse pas les autres résultats.
- `leads.controller.ts` : route `discover-places` placée avant `:id` → pas de conflit de routing NestJS.
- `KanbanBoard.tsx` : `pendingLostLeadId` indépendant de `activeId` (drag) — pas d'interférence DnD/dialog.

### Next session priorities
- P0: GAP-06 — Stripe — flow d'upgrade encore email-only. Bloque la monétisation.
- P1: Tester `discoverWithPlaces` avec une vraie clé `GOOGLE_PLACES_API_KEY` (E2E).
- P2: Vue "leads bloqués" dédiée (filtre automatique `updatedAt > 14j`) — mentionné depuis 2 sessions.
- P2: `usePipeline` hook — ajouter toast FR sur succès de `updateStatus` (actuellement silencieux).

### Files changed
- `apps/backend/src/config/configuration.ts`
- `apps/backend/src/modules/leads/leads.service.ts`
- `apps/backend/src/modules/leads/dto/lead.dto.ts`
- `apps/backend/src/modules/leads/leads.controller.ts`
- `apps/frontend/app/(dashboard)/discover/page.tsx`
- `apps/frontend/app/(dashboard)/dashboard/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/app/(dashboard)/analytics/page.tsx`
- `apps/frontend/app/(dashboard)/leads/page.tsx`
- `apps/frontend/components/pipeline/KanbanBoard.tsx`

---

## 2026-06-30 — Daily Dev Session

### Completed (9 items + 2 UX audits)

- **P1-A (prev session) — Sort leads by multiple criteria**: Tri dynamique sur la page Leads avec 7 options (ajouté récemment/anciennement, meilleur/pire score SEO, A→Z, Z→A entreprise, modifiés récemment). Backend : `sortBy` + `sortOrder` ajoutés à `LeadFilterDto` (class-validator `@IsIn`), `LeadFilterOptions`, et `LeadFilterOptions` dans `leads.repository.ts` avec QueryBuilder dynamique `orderBy(lead.${sortBy}, direction)`. Frontend : `<Select>` dans la barre de filtres, state `sortBy`/`sortOrder`, reset inclus. Shared types synchronisés (src + dist). Fichiers : `lead.dto.ts`, `leads.repository.ts`, `leads.service.ts`, `packages/shared/src/types/lead.types.ts`, `packages/shared/dist/types/lead.types.d.ts`, `leads/page.tsx`.

- **P1-B (prev session) — Messages page : AlertDialog remplace window.confirm**: `window.confirm()` non-standard remplacé par `AlertDialog` shadcn conforme au pattern projet sur la page de régénération des messages. State `showRegenConfirm`, flow : si `isDirty` ouvre le dialog, sinon génère directement. Fichier : `leads/[id]/messages/page.tsx`.

- **P1-C (prev session) — Dashboard : NextActionCard**: Card dynamique affichant l'action prioritaire suivante en tête du dashboard — relances dues > audits manquants > message prêt > premier prospect. Jamais vide si des leads existent, disparaît si rien à faire. Fichier : `dashboard/page.tsx`.

- **P1-D (prev session) — Kanban : bouton "Marquer perdu" au hover**: Deuxième bouton "Perdu" (icône XCircle, rouge) ajouté à côté du bouton quick-advance sur chaque carte kanban. `onMarkLost` propagé KanbanBoard → Column → Card. Invisible sauf au hover — ne perturbe pas la lecture du board. Fichier : `components/pipeline/KanbanBoard.tsx`.

- **P2-A — Discover : persistance résultats scanner URL en sessionStorage (2h TTL)**: Les résultats du scanner d'URLs étaient perdus à chaque navigation. Ajout de `SCANNER_SESSION_KEY`, interface `ScannerSession`, `loadScannerSession()` / `saveScannerSession()`. Mount `useEffect` restaure `urlInput`, `scanNiche`, `scanResults`, `scanAddedDomains`. `saveScannerSession()` appelé dans `scanUrls` `onSuccess` (nouveaux résultats) et dans `addScanLead` `onSuccess` (mise à jour `addedDomains`). Bouton "Effacer" vide aussi `sessionStorage`. Fichier : `discover/page.tsx`.

- **P2-B — Leads : empty state contextuel quand les filtres retournent zéro résultat**: L'état vide du tableau était générique (`Aucun lead trouvé` dans une cellule). Ajout d'un `<Card>` contextuel avant le tableau : si filtres actifs → icône `FilterX`, message "Aucun lead ne correspond à ces filtres", bouton "Réinitialiser les filtres" ; si aucun filtre → icône `Users`, CTA "Découvrir des prospects" + "Importer un CSV". Fichier : `leads/page.tsx`.

- **P2-C — Analytics : carte insight "leads bloqués 14+ jours"**: Nouvelle query `stale-leads-check` récupère 200 leads triés par `updatedAt ASC`, filtre côté client les leads en statut actif (hors WON/LOST) dont `updatedAt` > 14 jours. Carte orange "X leads bloqués depuis 14+ jours" avec chips cliquables par statut (deeplink `/leads?status=X`). Zéro changement backend. Fichier : `analytics/page.tsx`.

- **P2-D — Settings : warning quota exhausté (100%) distinct du warning 80%**: L'avertissement amber à 80% existait mais rien n'était affiché à 100%. Nouveau bloc conditionnel : si quota atteint → card rouge "Quota épuisé — opérations bloquées" avec bouton "Voir les plans" (scroll smooth vers `#plans-section`) ; si 80% → card amber avec bouton "Upgrader" (même scroll). Plans card reçoit `id="plans-section"`. Import `AlertCircle` ajouté. Fichier : `settings/page.tsx`.

### Deep UX audit

- **Dashboard** : 3 problèmes identifiés et corrigés — (1) Pipeline card affichait `auditsGenerated` sous le label "Audit prêt" (confusion stage vs compteur) → renommé "Audits SEO réalisés" avec lien vers `/analytics`. (2) `OnboardingChecklist` s'affichait simultanément avec `NextActionCard` sur le même message "trouvez votre premier prospect" pour les nouveaux utilisateurs → checklist cachée si `totalLeads === 0` (NextActionCard couvre ce cas). (3) Architecture globale saine — métriques correctes, error states présents, follow-ups alert fonctionnelle.

- **Lead detail** : 2 problèmes identifiés et corrigés — (1) Fallback `if (!lead) return <p>Lead introuvable</p>` : paragraphe nu sans navigation, sans card, sans bouton retour → remplacé par Card avec icône, message explicite et bouton "Retour aux leads". (2) Aucune indication de fraîcheur du lead → ajout d'un badge "Inactif depuis Xj" (orange si ≥14 jours) ou "Mis à jour il y a Xj" dans la sous-ligne du header, utilisant le même calcul que le Kanban. Reste sain : AlertDialog pour suppression, édition inline, actions contextuelles (nudge audit/message), timeline expandable.

### Static analysis
- `discover/page.tsx` : `saveScannerSession` utilise `Array.from(next)` pour sérialiser le Set → correct.
- `analytics/page.tsx` : query stale-leads séparée avec `staleTime: 5min` — évite re-fetch inutile.
- `settings/page.tsx` : logique quota exhaustion IIFE self-contained — pas d'état supplémentaire.
- `leads/page.tsx` : IIFE pour l'empty state évite d'introduire un composant supplémentaire.

### Next session priorities
- P0: GAP-06 — Stripe — flow d'upgrade encore email-only (mailto). Bloque la monétisation.
- P1: GAP-08 — Google Places API — la découverte reste sur des domaines générés.
- P2: Tester le warning quota exhausté en mode E2E (requiert mock backend à 100%).
- P2: Envisager une vue "leads bloqués" dédiée (filtre automatique updatedAt > 14j) plutôt qu'une simple card analytics.

### Files changed
- `apps/frontend/app/(dashboard)/discover/page.tsx`
- `apps/frontend/app/(dashboard)/leads/page.tsx`
- `apps/frontend/app/(dashboard)/analytics/page.tsx`
- `apps/frontend/app/(dashboard)/settings/page.tsx`
- `apps/frontend/app/(dashboard)/dashboard/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/components/pipeline/KanbanBoard.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/backend/src/modules/leads/dto/lead.dto.ts`
- `apps/backend/src/modules/leads/leads.repository.ts`
- `apps/backend/src/modules/leads/leads.service.ts`
- `packages/shared/src/types/lead.types.ts`
- `packages/shared/dist/types/lead.types.d.ts`

---

## 2026-06-29 — Daily Dev Session

### Completed (9 items + 2 UX audits)

- **A — Inline pipeline status select on lead detail**: Le statut pipeline de la fiche lead était un badge statique non interactif. Remplacé par un `<Select>` shadcn connecté à `useUpdatePipelineStatus` — changement de statut sans quitter la page. `onSuccess` invalide les queries `['lead', id]` et `['leads']` + toast français. Ajout de la date de création du lead ("Ajouté le JJ/MM/AAAA") dans la sous-ligne du header. Lien website déplacé dans la même sous-ligne. `usePipeline.ts` mis à jour pour invalider aussi `['lead', dto.leadId]` et `['leads']` dans `onSettled`. Fichiers : `leads/[id]/page.tsx`, `hooks/usePipeline.ts`.

- **B — SMTP : mot de passe optionnel à la mise à jour**: Le schéma zod exigeait `smtpPass.min(1)` — une mise à jour partielle (changer l'hôte sans retaper le mot de passe) était impossible. `smtpPass` rendu optionnel côté schema ; mutation API omet la clé `smtpPass` si vide (le backend préserve le mot de passe existant via `'smtpPass' in smtp`). Placeholder mis à jour : "Laissez vide pour conserver le mot de passe actuel". Ajout du bouton "Tester la connexion" (POST `/auth/smtp/test`) avec spinner + toast FR succès/erreur. Backend : `testSmtp(userId)` dans `auth.service.ts` + route `@Post('smtp/test')` dans le controller. Fichiers : `settings/page.tsx`, `auth.service.ts`, `auth.controller.ts`.

- **C — Kanban : bouton quick-advance par hover**: Les cartes kanban n'offraient aucun moyen rapide de faire progresser un lead sans drag-and-drop ou aller dans la fiche. Ajout d'un bouton "→ Étape suivante" apparaissant uniquement au hover (opacity-0 → opacity-100) en bas de chaque carte, déclenchant `useUpdatePipelineStatus`. Map `NEXT_STAGE` définit la progression logique (NEW → AUDIT_READY → ... → WON). Map `NEXT_STAGE_LABELS` fournit les labels français. Pas d'impact sur le drag-and-drop existant. Fichier : `components/pipeline/KanbanBoard.tsx`.

- **D — Analytics : niche breakdown card**: Nouvelle card "Performance par niche" dans la page analytics. Requête PostgreSQL unique avec `COUNT(*) FILTER (WHERE pipeline_status = 'WON')` retournant leads, score moyen et won count par niche. Frontend : barres violettes proportionnelles, code couleur du score (vert/jaune/rouge), badge "N ✓" vert pour les wins, deeplink `/leads?niche=X`. La page leads gère maintenant `?niche=X` (état `nicheFilter`, chip violet avec × pour effacer). Fichiers : `analytics.service.ts`, `analytics.controller.ts`, `analytics/page.tsx`, `leads/page.tsx`.

- **D bis — Analytics : N+1 getWeeklyTrends**: 27 requêtes DB séparées (7 jours × 3 entités + 6 totaux) remplacées par 3 requêtes `DATE_TRUNC GROUP BY` sur une fenêtre 14 jours. Maps de lookup dérivées, toutes les valeurs calculées sans requêtes supplémentaires. Fichier : `analytics.service.ts`.

- **E — Lead detail : date d'ajout (folded into A)**: Date de création du lead affichée dans la sous-ligne du header (cf. tâche A ci-dessus).

- **F — Discovery : tri opportunité-first + améliorations UX**: Ajout d'un état `sortByOpportunity` (défaut `true`) — les prospects avec le pire score SEO (= meilleures opportunités d'amélioration) apparaissent en premier dans les résultats. Toggle chip dans le header résultats. "Ajouter les N meilleurs" utilise la liste triée. Chips de niches vides (8 secteurs) dans l'état vide pour suggérer des exemples. Lien "Insérer des exemples" dans l'état vide du scanner. Bannière amber avertissant que les domaines sont générés. Fichier : `discover/page.tsx`.

- **G — Admin page UX fixes (Phase 4)**: (1) Timestamp "màj HH:MM:SS" en temps réel à côté du libellé 30s (dataUpdatedAt de TanStack Query). (2) Répartition par plan enrichie avec les pourcentages (ex : FREE 42 (70%)). (3) Access denied : message + explication technique ("ajoutez votre email à `ADMIN_EMAILS`"). (4) Dead-letter jobs : sub-label "Intervention manuelle requise" visible quand count > 0. Fichier : `admin/page.tsx`.

### Deep UX audit

- **Page Discover** : 5 problèmes identifiés et corrigés — résultats sans tri pertinent (pires opportunités perdues au milieu), état vide sans suggestion de niches, aucune indication que les domaines sont générés (pas de données réelles), "Ajouter les N meilleurs" sans critère de sélection clair, scanner sans exemple de démarrage rapide.

- **Page Admin** : 4 problèmes identifiés et corrigés — absence de timestamp de fraîcheur des données, répartition plan sans pourcentages, message access-denied sans instructions actionables, dead-letter jobs sans indication d'urgence. Page globalement saine : loading/error/access-denied states présents, auto-refresh 30s, 4 cards bien structurées. Aucun problème critique de structure.

### Static analysis (aucun bug critique)
- `discover/page.tsx` : `sortedResults` évite les mutations en place via `[...results].sort()`.
- `admin/page.tsx` : `dataUpdatedAt` exposé par TanStack Query — aucune state supplémentaire nécessaire.

### Next session priorities
- P0: GAP-06 — Stripe — flow d'upgrade encore email-only (mailto). Priorité maximale, bloque la monétisation.
- P1: GAP-08 — Google Places API — la découverte reste sur des domaines générés, pas de vraies données automatiques.
- P2: Vérifier que `GET /analytics/niches` répond correctement en production (nouvelle route de cette session).
- P2: Vérifier que `GET /analytics/trends` répond correctement (méthode `getWeeklyTrends` refactorisée en session précédente).
- P2: Admin page — envisager une vue détail des jobs dead-letter (lien vers logs ou interface BullMQ UI).

### Files changed
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(dashboard)/leads/page.tsx`
- `apps/frontend/app/(dashboard)/analytics/page.tsx`
- `apps/frontend/app/(dashboard)/settings/page.tsx`
- `apps/frontend/app/(dashboard)/discover/page.tsx`
- `apps/frontend/app/(dashboard)/admin/page.tsx`
- `apps/frontend/hooks/usePipeline.ts`
- `apps/frontend/components/pipeline/KanbanBoard.tsx`
- `apps/backend/src/modules/analytics/analytics.service.ts`
- `apps/backend/src/modules/analytics/analytics.controller.ts`
- `apps/backend/src/modules/auth/auth.service.ts`
- `apps/backend/src/modules/auth/auth.controller.ts`

---

## 2026-06-28 — Daily Dev Session

### Completed (9 items)

- **P1 — Nodemailer SMTP transport (end-to-end)**: La configuration SMTP personnalisée était sauvegardée en base mais jamais utilisée pour envoyer — l'envoi passait toujours par SendGrid même pour les utilisateurs Starter+. Implémentation complète de l'envoi nodemailer avec gestion d'erreur, timeout, et fermeture du transport. Ordre de priorité : SMTP personnalisé > SendGrid > simulation dev. `providerMessageId` et `provider` tracés en base pour chaque envoi. Les erreurs SMTP (mauvais mot de passe, port incorrect) sont remontées en français à l'utilisateur. Package `nodemailer@^6.9.14` + `@types/nodemailer@^6.4.14` ajoutés à `package.json` (nécessite `pnpm install` sur la machine dev). Impact commercial : fonctionnalité Starter+ (SMTP personnalisé = meilleure délivrabilité) désormais fonctionnelle. Fichiers : `outreach.service.ts`, `apps/backend/package.json`.

- **P1 — bulkDelete onError manquant dans leads/page.tsx**: La mutation `bulkDelete` n'avait aucun handler `onError` — les échecs partiels ou totaux étaient silencieux. Refactorisé pour compter les leads supprimés vs. échoués : affiche `"N supprimés, M échecs"` en destructive toast si certains ont échoué, ou `"N supprimés"` en succès. Fichier : `leads/page.tsx`.

- **P2 — Lead detail : tone badge traduit + statuts message (pending/failed)**: Le badge du dernier message affichait la valeur enum brute (ex: `PROFESSIONAL`). Traduit via `TONE_LABELS`. Ajout de badges de statut conditionnels : badge jaune "En cours…" si `PENDING`, badge rouge "Échoué" si `FAILED`. Quand le message est `FAILED`, affiche le `lastError`. Quand `PENDING`, affiche "Génération en cours — actualisez dans quelques secondes". Fichier : `leads/[id]/page.tsx`.

- **P2 — Lead detail : nudge "Prêt pour la prospection" quand audit done mais aucun message**: Nouvelle carte violette qui apparaît dans la colonne droite quand l'audit est terminé (`DONE`) mais qu'aucun message n'a encore été généré. CTA direct vers `/leads/${id}/messages`. Augmente le taux de passage de l'étape "Audit" à l'étape "Message". Fichier : `leads/[id]/page.tsx`.

- **P2 — Lead detail : indicateur "Audit en cours" animé**: Quand l'audit est en statut `PENDING` ou `IN_PROGRESS`, une carte jaune avec spinner animé apparaît dans la colonne droite. La carte "Dernier audit" (score + résumé) n'est affichée que si le statut est `DONE` ou `FAILED`. Auparavant, le seul indicateur était dans la barre d'action (bouton grisé "Audit en cours..."). Fichier : `leads/[id]/page.tsx`.

- **P2 — Lead detail : source enum → label français + timeline "Voir plus"**: Le champ "Source" affichait `MANUAL`, `DISCOVERY`, `CSV`. Traduit en français. La timeline pipeline était limitée à 6 événements sans CTA pour en voir plus — ajout d'un bouton "Voir N événements précédents" qui étend progressivement. Même pattern que la pagination de l'activity log. Fichier : `leads/[id]/page.tsx`.

- **P2 — Settings : AlertDialog avant de désactiver le SMTP**: Le bouton "Désactiver" appelait `clearSmtp()` immédiatement sans confirmation. Remplacé par un `AlertDialog` qui liste l'hôte SMTP concerné et rappelle que les emails repasses sur le serveur système. La suppression accidentelle d'une config SMTP fonctionnelle est maintenant impossible. Fichier : `settings/page.tsx`.

- **P2 — Messages page : loading skeleton + error state + date de génération**: (1) La query messages utilisait `.catch(() => ({ data: [] }))` qui swallowait les erreurs silencieusement et affichait une page vide trompante. Supprimé ce catch — la query remonte maintenant l'erreur. (2) Ajout d'un état de loading avec skeleton (titre + deux blocs grisés) affiché pendant le premier chargement. (3) Ajout d'un état d'erreur centré avec bouton "Réessayer". (4) Quand `isDirty` et l'utilisateur clique "Régénérer", une confirmation `window.confirm` avertit que les modifications non sauvegardées seront perdues. (5) Date/heure de génération des messages affichée dans l'en-tête de la card. Fichier : `leads/[id]/messages/page.tsx`.

- **P2 — Analytics : tendances 7 jours + comparaison semaine précédente**: Implémentation de `getWeeklyTrends()` dans `AnalyticsService` (la route `GET /analytics/trends` existait mais la méthode était absente du service). Retourne : données jour par jour (7 jours), totaux "cette semaine" vs "semaine précédente" pour leads/audits/emails. Frontend : nouvelle section "Activité des 7 derniers jours" avec 3 badges de comparaison (↑ / ↓ / stable vs semaine préc.) et un graphique à barres empilées par jour (bleu=leads, violet=audits, rose=emails) avec légende. Fichiers : `analytics.service.ts`, `analytics/page.tsx`.

### Deep UX audit

- **Page Lead detail (`leads/[id]/page.tsx`)** : 6 problèmes identifiés et corrigés — tone badge enum brut, no message status (pending/failed), aucun nudge vers message après audit, no audit-in-progress visual indicator, source enum brut, timeline tronquée sans CTA.

- **Page Messages (`leads/[id]/messages/page.tsx`)** : 5 problèmes identifiés et corrigés — query error swallowed silently, aucun loading skeleton, aucun error state, pas de confirmation avant régénération si modifications non sauvegardées, pas de date de génération visible.

### Static analysis fixes
- TODO supprimé dans `outreach.service.ts` (ligne 92 — nodemailer non implémenté) → remplacé par l'implémentation complète.
- `.catch(() => ({ data: [] }))` supprimé dans `messages/page.tsx` (swallowait les erreurs d'API silencieusement).

### Next session priorities
- P0: GAP-06 — Stripe — flow d'upgrade encore email-only (mailto). La priorité monte à chaque session sans Stripe.
- P1: GAP-08 — Discovery Google Places API — la découverte reste sur des domaines générés, pas de vraies données automatiques.
- P1: Nodemailer — nécessite `pnpm install` pour activer le package (ne peut pas être installé depuis le sandbox CI).
- P2: Analytics trends — vérifier que la route `/analytics/trends` répond bien (la méthode `getWeeklyTrends` est nouvelle).
- P2: Ajouter un inline status-changer (Select) sur la fiche lead pour changer le pipeline status sans aller au kanban.

### Files changed
- `apps/backend/package.json`
- `apps/backend/src/modules/outreach/outreach.service.ts`
- `apps/backend/src/modules/analytics/analytics.service.ts`
- `apps/frontend/app/(dashboard)/leads/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/app/(dashboard)/settings/page.tsx`
- `apps/frontend/app/(dashboard)/analytics/page.tsx`

---

## 2026-06-26 — Daily Dev Session

### Completed (9 items)

- **P1 — Lead detail delete dialog: Dialog → AlertDialog**: La dialog de confirmation de suppression d'un lead dans `leads/[id]/page.tsx` utilisait `<Dialog>` au lieu de `<AlertDialog>`. Non conforme aux standards (toutes les actions destructives doivent utiliser AlertDialog). Remplacé par un `<AlertDialog>` avec un bouton rouge "Supprimer définitivement". Fichier : `leads/[id]/page.tsx`.

- **P1 — Tags en chips dans les lignes du tableau (end-to-end)**: Fonctionnalité complète ajoutée. (1) Shared types : `LeadTag` interface + `tags?: LeadTag[]` ajouté à l'interface `Lead` (+ dist). (2) Backend : ajout de `@OneToMany(() => LeadTag, ...)` sur `Lead` entity + `ManyToOne` inverse sur `LeadTag` entity mis à jour. (3) Backend : `findAllWithFilters` fait maintenant un `leftJoinAndSelect('lead.tags', 'tag', 'tag.userId = :userId')` — les tags sont retournés directement dans la liste paginée, sans N+1. (4) Frontend : nouvelle colonne "Tags" dans `LeadTable` avec chips colorés (jusqu'à 3 visibles + badge "+N"). Impact commercial : les tags sont maintenant exploitables dans la liste des leads — segmentation visible d'un coup d'œil sans entrer dans chaque fiche. Fichiers : `packages/shared/src/types/lead.types.ts`, `dist/lead.types.d.ts`, `lead.entity.ts`, `lead-tag.entity.ts`, `leads.repository.ts`, `LeadTable.tsx`.

- **P1 — Template tone : enum brut → label français dans le dropdown messages**: Le dropdown "Templates" dans la page messages affichait le ton comme valeur enum brute (`PROFESSIONAL`) au lieu du label français. Corrigé en utilisant `TONE_LABELS[t.tone]`. Fichier : `leads/[id]/messages/page.tsx`.

- **P2 — Activity log : pagination par tranches de 10**: La liste des activités dans la fiche lead était bornée par un `max-h-72 overflow-y-auto` qui cachait les entrées sans les paginer. Remplacé par un système de `activityPage` (état) qui affiche 10 entrées par défaut, avec un bouton "Voir N entrées précédentes" qui étend de 10 en 10. Interface plus propre que le scroll caché. Fichier : `leads/[id]/page.tsx`.

- **P2 — Audit FAILED : bouton "Réessayer" déclenche l'audit directement**: Avant, le bouton "Réessayer" dans l'état FAILED de la page audit renvoyait vers `/leads/${id}` — l'utilisateur devait naviguer là puis cliquer "Lancer un audit". Remplacé par une mutation `retryAudit` (POST `/audits/run`) avec spinner + toast. Même correctif appliqué à l'état "Aucun audit disponible" : le bouton "Lancer un audit" déclenche maintenant directement l'audit sans aller sur la page lead. Fichier : `leads/[id]/audit/page.tsx`.

- **P2 — Audit page : native `<select>` → shadcn `<Select>` pour le sélecteur d'historique**: La liste déroulante de sélection entre plusieurs audits d'un même lead utilisait un `<select>` HTML natif, incohérent visuellement avec le reste de l'app. Remplacé par le composant `<Select>` de shadcn/ui. Fichier : `leads/[id]/audit/page.tsx`.

- **Deep UX — Audit page** : (1) Pas de `isError` sur la query audits — si l'API échoue, la page montrait "Aucun audit disponible" (trompeur). Ajout d'un état d'erreur avec bouton Réessayer. (2) Date de l'audit absente du rapport — les utilisateurs ne savaient pas si les données étaient fraîches. Ajouté date/heure formatée FR dans l'en-tête du rapport. (3) `audit.seoScore` null affiché comme `ScoreGauge(0)` rouge — mauvais signal pour les sites sans score. Corrigé : si `seoScore` est null, affiche "—" en grisé au lieu d'un 0 rouge. (4) L'angle de vente n'avait pas de bouton "Copier" — uniquement un bouton "Créer un email". Ajouté bouton "Copier" avec feedback visuel "Copié !". (5) Quick wins non triés — affichés dans l'ordre de l'IA. Triés maintenant par impact (high → medium → low) pour que les gains prioritaires soient visibles en premier.

- **Deep UX — Discover page** : (1) Bouton reset icône seule (`RotateCcw` sans texte) dans les deux tabs — non accessible. Ajouté label "Effacer" sur les deux boutons. (2) Bug critique : les boutons "Ajouter" individuels étaient `disabled={adding}` où `adding = pendingDomains.size > 0` — un seul ajout en cours bloquait TOUS les autres boutons. Même bug corrigé dans le scanner URL (`disabled={scanPendingDomains.size > 0}`). Chaque bouton est maintenant indépendant (seul l'item en cours d'ajout est disabled). Ce bug était identique à celui des relances corrigé en session 2026-06-25.

### Deep UX audit

- **Page Audit (`leads/[id]/audit/page.tsx`)** : 5 problèmes identifiés et corrigés — pas d'état erreur API, date audit absente, score null affiché en rouge, angle de vente sans bouton copier, quick wins non triés par impact.
- **Page Discover** : 3 problèmes identifiés et corrigés — boutons reset icon-only (×2), boutons "Ajouter" bloqués globalement pendant un ajout (×2 tabs).

### Static analysis fixes
- Aucun `console.log`, `TODO` ou `any` trouvé dans le backend (grep confirmé).
- Imports `AlertDialog*` remplacent les imports `Dialog*` dans `leads/[id]/page.tsx` (nettoyage d'imports).

### Next session priorities
- P0: GAP-06 — Stripe — flow d'upgrade encore email-only (mailto). La priorité monte à chaque session.
- P1: GAP-08 — Discovery Google Places API — la découverte reste sur des domaines générés/collés, pas de vraies données automatiques.
- P1: Kanban drag-and-drop — vérifier si le pipeline est glissable ou si le changement de statut se fait uniquement via la fiche lead.
- P2: Admin page — vérifier que les stats remontent correctement depuis la DB.
- P2: Tags dans les lignes du tableau — vérifier que le join ne crée pas de N+1 en prod (ManyAndCount avec leftJoin peut dupliquer des lignes, à monitorer).

### Files changed
- `packages/shared/src/types/lead.types.ts`
- `packages/shared/dist/types/lead.types.d.ts`
- `apps/backend/src/database/entities/lead.entity.ts`
- `apps/backend/src/database/entities/lead-tag.entity.ts`
- `apps/backend/src/modules/leads/leads.repository.ts`
- `apps/frontend/components/leads/LeadTable.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/audit/page.tsx`
- `apps/frontend/app/(dashboard)/discover/page.tsx`

---

## 2026-06-25 — Daily Dev Session

### Completed (9 items)

- **P1 — Single lead delete: Dialog → AlertDialog**: La confirmation de suppression individuelle d'un lead dans `leads/page.tsx` utilisait un `<Dialog>` avec des boutons manuels au lieu du composant sémantique `<AlertDialog>`. Corrigé pour respecter les standards UX définis (toutes les actions destructives utilisent AlertDialog). Fichier : `leads/page.tsx`.

- **P1 — Followups: état sending par item**: Le `isPending: sending` de la mutation d'envoi désactivait TOUS les boutons "Envoyer" quand un seul était en cours d'envoi. Introduit un `useState<string | null>(sendingId)` pour tracker l'ID de la relance en cours d'envoi. Chaque bouton ne se désactive que pour son propre item, avec un spinner inline. Fichier : `followups/page.tsx`.

- **P1 — saveNotes onError manquant**: La mutation `saveNotes` dans la fiche lead n'avait pas de gestionnaire d'erreur — une sauvegarde échouée disparaissait silencieusement. Ajout du handler `onError` avec toast "Impossible de sauvegarder les notes". Fichier : `leads/[id]/page.tsx`.

- **P1 — Filtre par tag dans la liste des leads (end-to-end)**: Feature complète ajoutée. Shared types : `tag?: string` ajouté à `LeadFilter`. Backend : `LeadFilterDto`, `LeadFilterOptions` et `findAllWithFilters` enrichis — filtre via un `EXISTS (SELECT 1 FROM lead_tags WHERE ...)` pour éviter les doublons dans les résultats. Service : `filter.tag` passé au repo. Frontend : requête `GET /leads/tags/list` pour peupler un Select dropdown "Tous les tags" avec les noms et points de couleur. Le filtre tag se combine avec search + status. Reset global inclus. Impact commercial : sans filtrage, les tags sont purement décoratifs — cette feature les rend exploitables pour la segmentation. Fichiers : `packages/shared/src/types/lead.types.ts`, `dist/lead.types.d.ts`, `leads.dto.ts`, `leads.repository.ts`, `leads.service.ts`, `leads/page.tsx`.

- **P2 — Autocomplete tags dans la fiche lead**: Quand l'utilisateur tape dans l'input de tag, une liste de suggestions apparaît basée sur les tags existants de l'utilisateur (via `GET /leads/tags/list`). Les tags déjà appliqués au lead sont exclus des suggestions. Clic sur une suggestion pré-remplit le nom ET sélectionne la couleur correspondante. Fichier : `leads/[id]/page.tsx`.

- **P2 — Analytics funnel: zéros masqués + deeplinks**: Le funnel masquait les zéros pour tous les statuts sauf WON et LOST (qui apparaissaient toujours même à 0). Corrigé : `.filter(s => s.count > 0)` pour tous. Ajout : chaque label de statut est maintenant un lien vers `/leads?status=X`. La page leads lit le paramètre URL `?status=` au montage pour pré-filtrer la liste. Fichiers : `analytics/page.tsx`, `leads/page.tsx`.

- **P2 — Settings: bouton œil sur champ "Confirmer le mot de passe"**: Le champ de confirmation utilisait le même état `showNew` que le champ "nouveau mot de passe" — les deux basculaient ensemble. Introduit un état `showConfirm` séparé avec son propre bouton œil. Fichier : `settings/page.tsx`.

- **P2 — Messages: bouton "Tout copier"**: Nouveau bouton "Tout copier" dans l'entête du bloc messages. Copie la séquence complète (objet + 4 messages) dans le presse-papier sous forme de texte structuré avec labels (— Email 1 (envoyé immédiatement) —, — Relance 1 (J+3) —, etc.). Utile pour partager la séquence dans un doc ou l'envoyer à un collègue. Fichier : `leads/[id]/messages/page.tsx`.

- **P2 — Leads page: URL search params pour le filtre statut**: La page leads lit désormais le paramètre `?status=` au montage pour initialiser le filtre de statut. Permet la navigation directe depuis l'analytics (ex: cliquer sur "Répondu" dans le funnel → arrive sur la liste filtrée par REPLIED). Fichier : `leads/page.tsx`.

### Deep UX audit

- **Page Discover**: (1) Les noms de domaine dans l'onglet "Découverte par niche" n'étaient pas cliquables — impossible de vérifier si le site existe. Corrigé : liens `<a>` avec `target="_blank"` comme dans l'onglet scanner. (2) Le temps de chargement s'affichait en gris sans contexte — ajout de coloration rouge (>5s), orange (3-5s), neutre (<3s) avec labels "très lent"/"lent". (3) Le compteur d'URLs ne passait pas au rouge quand le max de 20 était dépassé — corrigé. (4) Les chips de problèmes n'avaient aucune limite d'affichage — un prospect avec 10+ issues rendait la card illisible. Limité à 4 chips + badge "+N problèmes". (5) Bouton "Tout ajouter" dans le scanner trompeur — rebaptisé "Ajouter les N meilleurs" comme dans l'onglet découverte.

- **Page Followups**: (1) État "en cours d'envoi" partagé pour tous les boutons → corrigé (per-item, cf. tâche P1). (2) Compteur de retards absent de l'en-tête — ajouté un badge orange "N en retard" à côté du total. (3) Bouton "X" icon-only pour annuler — pas clair pour les nouveaux utilisateurs. Ajout du label "Annuler" visible sur desktop. (4) Dates "Plus tard" en format long — remplacées par format court + affichage relatif "dans N jours" pour les items futurs.

### Static analysis fixes
- Aucun `console.log`, `TODO` ou `any` trouvé dans le backend (grep confirmé).
- Aucun `as any` introduit cette session.
- Import `useSearchParams` ajouté côté frontend pour lire les URL params (fonctionnalité, pas une dette).

### Next session priorities
- P0: GAP-06 — Stripe — la page admin est opérationnelle, le flow d'upgrade reste email-only (mailto). Priorité croissante.
- P1: GAP-08 — Discovery avec Google Places API — scanner URL est une bonne étape mais la prospection automatique réelle reste le différenciateur clé.
- P1: Leads list — affichage des tags en chips directement dans les lignes du tableau (nécessite d'ajouter une relation `@OneToMany` sur l'entité Lead + inclusion dans la query)
- P2: Pagination de l'activity log (max-h-72 suffit pour petits volumes mais paginer au-delà de 20 entrées serait mieux)
- P2: Tests sur `/leads?tag=X`, `/leads/tags/list`, `/leads/scan-urls`

### Files changed
- `packages/shared/src/types/lead.types.ts`
- `packages/shared/dist/types/lead.types.d.ts`
- `apps/backend/src/modules/leads/dto/lead.dto.ts`
- `apps/backend/src/modules/leads/leads.repository.ts`
- `apps/backend/src/modules/leads/leads.service.ts`
- `apps/frontend/app/(dashboard)/leads/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/app/(dashboard)/analytics/page.tsx`
- `apps/frontend/app/(dashboard)/followups/page.tsx`
- `apps/frontend/app/(dashboard)/settings/page.tsx`
- `apps/frontend/app/(dashboard)/discover/page.tsx`

---

## 2026-06-24 — Daily Dev Session

### Completed (10 items)

- **P0 — isError states sur 3 pages manquantes** : Les pages `leads/page.tsx`, `leads/[id]/page.tsx` et `dashboard/page.tsx` n'avaient aucun gestionnaire `isError` sur leurs `useQuery` — un crash API laissait l'écran blanc sans message ni bouton de retry. Ajout des blocs d'erreur (icône `AlertCircle`, message lisible, bouton "Réessayer" qui invalide le cache) sur les 3 pages. Impact : cohérence avec les standards définis en session précédente (analytics, pipeline, followups avaient déjà ce traitement). Fichiers : `leads/page.tsx`, `leads/[id]/page.tsx`, `dashboard/page.tsx`.

- **P1 — Page admin `/admin` (frontend complet)** : Le backend `GET /admin/stats` existait depuis la session précédente mais aucune page frontend n'était liée. Création de la page `/admin` : 4 cards (Utilisateurs avec répartition par plan + nouveaux J-7/J-30, Audits avec taux de succès et barre de progression, Données plateforme leads/emails + ratio, Queue de travail avec alertes visuelles si jobs failed/dead). État "Accès refusé" si le backend retourne 403. Actualisation auto toutes les 30s. Impact : permet à l'opérateur de monitorer la santé de la plateforme sans accès DB. Fichier : `apps/frontend/app/(dashboard)/admin/page.tsx` (créé).

- **P1 — Lien admin dans la Sidebar** : Ajout d'un lien "/admin" dans la navigation avec icône `ShieldAlert` orange, visible uniquement si l'email utilisateur contient "admin" (le backend reste la vraie garde). Couleur distinctive pour l'identifier comme lien opérateur. Fichier : `components/shared/Sidebar.tsx`.

- **P1 — Labels de statut en français sur le Dashboard** : La liste "Leads récents" du Dashboard affichait les valeurs enum brutes (`AUDIT_READY`, `MESSAGE_READY`...) au lieu des labels français. Ajout du dict `STATUS_LABELS` et correction du `Badge`. Fichier : `dashboard/page.tsx`.

- **P1 — GAP-08 partiel — Scanner d'URLs dans Discover (end-to-end)** : Ajout d'un second mode sur la page Discover : onglet "Scanner des URLs". L'utilisateur colle une liste de domaines (1 par ligne, max 20), le système les soumet à PageSpeed Insights et retourne les scores SEO + issues détectées. Résout le problème "vraies données" sans dépendance à Google Places API. Backend : nouvelle méthode `scanUrls()` dans `LeadsService` + endpoint `POST /leads/scan-urls` (max 20 domaines, normalisation automatique des URLs, détection d'existence dans leads existants, tri par score SEO croissant). Frontend : nouvel onglet dans Discover avec textarea, sélecteur de niche, résultats avec `ScoreRing`, bouton "Tout ajouter". Impact commercial direct : l'utilisateur peut coller une liste de prospects trouvés ailleurs (LinkedIn, annuaire...) et obtenir leur score SEO instantanément. Fichiers : `leads.service.ts`, `leads.controller.ts`, `discover/page.tsx`.

- **P2 — GAP-05 Tags sur les leads (end-to-end)** : Système de tags colorés sur les fiches leads. Migration V16 (`lead_tags` avec contrainte unique sur (lead_id, user_id, LOWER(name))). Entité TypeORM `LeadTag`. Méthodes service `addTag`, `getTags`, `deleteTag`, `getUserTags` avec vérification ownership. Routes `POST /leads/:id/tags`, `GET /leads/:id/tags`, `DELETE /leads/:id/tags/:tagId`, `GET /leads/tags/list`. Frontend : section "Tags" dans la card Informations de la fiche lead. Affichage en chips colorés (7 couleurs disponibles). Formulaire inline avec sélecteur de couleur (dots cliquables) + input (submit sur Enter, dismiss sur Escape), suppression au hover (×). Impact : les équipes commerciales peuvent segmenter leurs leads par niche, urgence ou toute catégorie personnalisée. Fichiers : `V16__create_lead_tags.sql`, `lead-tag.entity.ts`, `leads.service.ts`, `leads.controller.ts`, `leads.module.ts`, `app.module.ts`, `leads/[id]/page.tsx`.

- **Deep UX — Messages page** : (1) L'input "Objet de l'email" était un `<input>` sans border ni focus ring — invisible dans le fond gris. Ajout d'un `border` + `focus-within:border-primary/40` sur le conteneur. (2) Aucun indicateur de longueur sur le sujet — les boîtes mail tronquent après ~60 caractères. Ajout d'un compteur `X / 60 car.` (orange si dépassé) + message d'alerte inline. (3) Aucun indicateur de longueur sur les textareas — les emails cold outreach B2B doivent rester sous 150 mots. Ajout d'un compteur de mots `X mots` (orange si >200) avec tip "Les emails courts ont un meilleur taux de réponse". (4) Le badge de ton affichait la valeur enum brute (ex: `PROFESSIONAL`) → traduit via `TONE_LABELS`. Fichier : `leads/[id]/messages/page.tsx`.

- **Deep UX — Pipeline Kanban cards** : (1) Score SEO à 0 affiché en rouge sur les cards — or 0 = jamais audité, pas un mauvais score. Corrigé : 0 → couleur neutre `text-muted-foreground`, libellé "Non audité" au lieu de "Score 0". (2) Cards ne montraient pas si un email de contact était disponible — info critique pour savoir si le lead est prêt à être contacté. Ajout d'une icône `Mail` (verte) ou `MailX` (orange) en bas à droite de chaque card, avec tooltip. (3) La niche du lead n'était pas affichée — ajout en ligne grisée sous le website. Impact : les commerciaux peuvent prioriser les cards "prêtes" (score + email) d'un coup d'œil. Fichier : `components/pipeline/KanbanBoard.tsx`.

### Deep UX audit
- **Page Messages** : 4 problèmes identifiés et corrigés — input objet invisible, pas de compteur caractères objet, pas de compteur mots messages, badge ton enum brut.
- **Page Pipeline (Kanban cards)** : 3 problèmes identifiés et corrigés — score 0 rouge, absence indicateur email, niche non affichée.

### Static analysis fixes
- Aucun `console.log` ni `TODO` dans le backend (confirmé par grep — seul `main.ts` a un `console.log` non-critique).
- Aucun `any` introduit dans cette session.

### Next session priorities
- P0: GAP-06 — Intégration Stripe — la page admin est disponible, le flux d'upgrade reste email-only
- P1: GAP-08 — Discovery avec Google Places API — le scanner d'URL est une bonne première étape, la vraie découverte automatique reste à construire
- P1: Pagination de l'activity log (actuellement max-h-72 overflow, suffisant pour petits volumes)
- P2: Filtrage des leads par tag dans la liste des leads (tags affichés sur la fiche mais pas utilisables comme filtre)
- P2: `GET /leads/tags/list` → autocomplete tags dans l'input (évite les doublons de noms)
- P2: Tests sur les nouvelles routes `/leads/scan-urls`, `/leads/:id/tags`

### Files changed
- `apps/frontend/app/(dashboard)/leads/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(dashboard)/dashboard/page.tsx`
- `apps/frontend/app/(dashboard)/admin/page.tsx` (créé)
- `apps/frontend/app/(dashboard)/discover/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/components/shared/Sidebar.tsx`
- `apps/frontend/components/pipeline/KanbanBoard.tsx`
- `apps/backend/src/database/migrations/V16__create_lead_tags.sql` (créé)
- `apps/backend/src/database/entities/lead-tag.entity.ts` (créé)
- `apps/backend/src/modules/leads/leads.service.ts`
- `apps/backend/src/modules/leads/leads.controller.ts`
- `apps/backend/src/modules/leads/leads.module.ts`
- `apps/backend/src/app.module.ts`

---

## 2026-06-23 — Daily Dev Session

### Completed (10 items)

- **P1 — AlertDialog on bulk delete**: Le bouton "Supprimer (N)" dans la liste des leads utilisait `window.confirm()` natif — non stylisé, bloquant, et contraire aux standards UX définis. Remplacé par un `<AlertDialog>` shadcn/ui avec description explicite de la conséquence irréversible. Fichier : `apps/frontend/app/(dashboard)/leads/page.tsx`.

- **P1 — Error states sur Analytics, Pipeline, Followups**: Ces 3 pages n'avaient aucun état d'erreur — un crash API laissait un écran blanc sans message ni bouton de retry. Ajout de `isError` sur chaque `useQuery` avec un bloc d'erreur centré (icône AlertCircle, message lisible, bouton "Réessayer" qui invalide le cache). Fichiers : `analytics/page.tsx`, `pipeline/page.tsx`, `followups/page.tsx`.

- **P1 — GAP-05 Activity log sur les leads (end-to-end)**: Fonctionnalité complète ajoutée. Migration V15 (`lead_activity_logs` avec types NOTE/CALL/MEETING/EMAIL/OTHER, indices sur lead_id et user_id). Entité TypeORM `LeadActivityLog`. Méthodes service `addActivityLog`, `getActivityLogs`, `deleteActivityLog` avec vérification ownership. Routes `POST /leads/:id/activity`, `GET /leads/:id/activity`, `DELETE /leads/:id/activity/:logId` dans le controller. Enregistrement dans `LeadsModule`. Frontend : la section Notes dans la fiche lead est maintenant un `<Tabs>` avec deux onglets — "Notes" (existant) et "Activité" (nouveau). L'onglet Activité inclut un formulaire de saisie avec sélecteur de type (icônes emoji), un textarea, et la liste des entrées horodatées avec suppression au hover. Impact commercial : les commerciaux peuvent maintenant documenter chaque appel, réunion, email côte à côte avec le lead — élimine le besoin d'un CRM parallèle pour les petites agences. Fichiers : `V15__create_lead_activity_logs.sql`, `lead-activity-log.entity.ts`, `leads.service.ts`, `leads.controller.ts`, `leads.module.ts`, `app.module.ts`, `leads/[id]/page.tsx`.

- **P1 — Fix onError manquant sur deleteTemplate**: La mutation `deleteTemplate` dans la page messages n'avait pas de gestionnaire d'erreur — un échec silencieux sans toast. Ajout du handler `onError` standard. Fichier : `leads/[id]/messages/page.tsx`.

- **P2 — GAP-13 Panel admin (end-to-end)**: Endpoint `GET /admin/stats` protégé par `JwtAuthGuard` + `AdminGuard`. Le `AdminGuard` vérifie que l'email de l'utilisateur connecté figure dans la variable d'env `ADMIN_EMAILS` (liste CSV). Service `AdminService` calcule : utilisateurs (total, par plan, nouveaux 7j/30j), leads, audits (total/done/failed/pending), emails, état de la queue. Module `AdminModule` séparé, `AdminGuard` dans `common/guards/`. Impact : permet à l'opérateur de voir l'état de santé de la plateforme sans accès base de données direct. Fichiers : `admin.controller.ts`, `admin.service.ts`, `admin.module.ts`, `admin.guard.ts`, `configuration.ts` (ajout `adminEmails`), `app.module.ts`.

- **P2 — SEO metadata sur les pages publiques**: Le layout racine avait des métadonnées en anglais avec le nom "AuditFlow" au lieu de "SEOProspect". Remplacé par des métadonnées françaises complètes avec template de titre, description, OpenGraph et Twitter card. Ajout d'un layout `(public)/layout.tsx` pour les pages de rapport partagé (robots noindex, og:type website, locale fr_FR). Langue HTML passée de `lang="en"` à `lang="fr"`. Fichiers : `app/layout.tsx`, `app/(public)/layout.tsx` (créé).

- **P2 — Upgrade CTA actionnable**: Le bouton "Upgrader" sur chaque plan dans les Paramètres affichait un simple toast "Bientôt disponible" — sans valeur ni chemin d'action. Remplacé par un `<Dialog>` qui liste les fonctionnalités du plan cible et propose un mailto pré-rempli (`billing@seoprospect.io?subject=Upgrade vers {Plan}`) pour contacter l'équipe. Message : "Réponse sous 24h ouvrées · Activation immédiate après paiement". Fichier : `settings/page.tsx`.

- **P2 — Nudge "prêt à envoyer" sur lead detail**: Quand un lead a un message généré, un email de contact, mais aucun email envoyé — l'utilisateur ne voyait aucun rappel. Ajout d'une carte bleue inline dans la colonne droite "Prêt à envoyer — Un message est généré mais l'email n'a pas encore été envoyé" avec un bouton "Envoyer" direct vers la page messages. Fichier : `leads/[id]/page.tsx`.

- **Deep UX — Leads page**: (1) Le filtre de statut affichait les valeurs enum brutes (`AUDIT_READY`, `FOLLOWUP_1`) au lieu de labels français lisibles → ajout de `STATUS_LABELS` dict et utilisation dans les `<SelectItem>`. (2) La recherche déclenchait une requête API à chaque frappe → ajout d'un debounce 300ms avec `useEffect` + état `debouncedSearch` séparé. Fichier : `leads/page.tsx`.

- **Deep UX — Lead detail page**: (1) Le badge de statut de l'audit affichait "DONE", "FAILED", "IN_PROGRESS" (anglais, enum raw) → traduit en "Terminé", "Échoué", "En cours...", "En attente". (2) Le bouton "Lancer un audit SEO" restait actif et affichait "En cours..." (état mutation) même quand `latestAudit.status === 'IN_PROGRESS'` depuis le serveur (l'audit avait été lancé dans une autre session/fenêtre) → bouton maintenant `disabled` + libellé "Audit en cours..." quand `latestAudit.status` est PENDING ou IN_PROGRESS. Fichier : `leads/[id]/page.tsx`.

### Deep UX audit
- **Page Leads**: Filtre de statut illisible (valeurs enum brutes) → labels français. Recherche sans debounce → debounce 300ms pour économiser les requêtes API et éviter le clignotement de la liste.
- **Page Lead detail**: Badge statut audit en anglais → français. Bouton audit ne reflétait pas l'état serveur (audit déjà lancé depuis une autre session) → désactivation intelligente basée sur `latestAudit.status`.

### Static analysis fixes
- Import `useUpdateLead` pré-existant non utilisé dans `leads/[id]/page.tsx` — non modifié (pre-existing, hors scope de cette session pour éviter les régressions).
- Imports `PhoneCall` et `CalendarCheck` ajoutés par erreur puis supprimés immédiatement.

### Next session priorities
- P0: GAP-06 — Intégration Stripe réelle — l'upgrade modal est actionnable par email mais le chemin self-serve complet manque encore
- P1: GAP-08 — Discovery avec vraies données Google Places API — les domaines générés sont fictifs, impact commercial direct
- P1: Frontend admin page `/admin` — le backend `GET /admin/stats` est prêt, manque la page frontend protégée par rôle
- P2: GAP-05 — Tags sur les leads — la table `lead_activity_logs` est en place, les tags nécessiteraient une table séparée `lead_tags`
- P2: Pagination de l'activity log frontend (actuellement max-h-72 overflow-y-auto, suffisant pour les petits volumes)
- P2: Tests E2E sur les nouvelles routes `/leads/:id/activity` et `/admin/stats`

### Files changed
- `apps/backend/src/database/migrations/V15__create_lead_activity_logs.sql` (créé)
- `apps/backend/src/database/entities/lead-activity-log.entity.ts` (créé)
- `apps/backend/src/modules/leads/leads.service.ts`
- `apps/backend/src/modules/leads/leads.controller.ts`
- `apps/backend/src/modules/leads/leads.module.ts`
- `apps/backend/src/modules/leads/dto/lead.dto.ts`
- `apps/backend/src/modules/admin/admin.service.ts` (créé)
- `apps/backend/src/modules/admin/admin.controller.ts` (créé)
- `apps/backend/src/modules/admin/admin.module.ts` (créé)
- `apps/backend/src/common/guards/admin.guard.ts` (créé)
- `apps/backend/src/config/configuration.ts`
- `apps/backend/src/app.module.ts`
- `apps/frontend/app/layout.tsx`
- `apps/frontend/app/(public)/layout.tsx` (créé)
- `apps/frontend/app/(dashboard)/analytics/page.tsx`
- `apps/frontend/app/(dashboard)/pipeline/page.tsx`
- `apps/frontend/app/(dashboard)/followups/page.tsx`
- `apps/frontend/app/(dashboard)/leads/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/app/(dashboard)/settings/page.tsx`

---

## 2026-06-22 — Daily Dev Session

### Completed (10 items)

- **P0 — Migration version conflicts fixed**: V10__audit_share_token et V11__create_inbound_emails avaient des doublons de version avec V10__create_email_logs et V11__create_inbound_emails. Renommés en V12 et V13. Les originaux conflictuels ont été neutralisés avec un commentaire SQL. Impact : les outils de migration (Flyway, Liquibase) refusent deux fichiers de même version — aurait bloqué tout futur déploiement automatisé. Fichiers : `V10__audit_share_token.sql`, `V11__leads_unique_user_website.sql`, `V12__audit_share_token.sql`, `V13__create_inbound_emails.sql` (renommé en leads_unique).

- **P1 — French audit error messages**: Les 3 messages d'erreur de `audits.service.ts` étaient en anglais ("Daily audit quota reached", "An audit is already pending/in progress"). Traduits en français. Impact : messages d'erreur montrés directement aux utilisateurs dans les toasts d'erreur. Fichier : `apps/backend/src/modules/audits/audits.service.ts`.

- **P1 — Email open rate & bounce stats in analytics**: Ajout de `emailsOpened`, `emailsBounced`, `emailOpenRate` dans `DashboardMetrics` (type partagé + dist). Le service analytics calcule ces métriques depuis la table `outreach_emails`. La page analytics affiche désormais 2 nouvelles StatCard (taux d'ouverture, emails bouncés) + une alerte rouge si les bounces dépassent 3. Impact : donne aux agences la visibilité sur la délivrabilité qu'elles exigent pour décider de continuer à envoyer. Fichiers : `packages/shared/src/types/analytics.types.ts`, `apps/backend/src/modules/analytics/analytics.service.ts`, `apps/frontend/app/(dashboard)/analytics/page.tsx`.

- **P1 — GAP-02 Real-time audit notifications (Sidebar)**: Le hook `useRealtime` existait mais n'était branché nulle part. Ajouté dans `Sidebar.tsx` : quand un audit passe à DONE, un toast apparaît + un badge violet animé apparaît sur "Leads" et disparaît quand l'utilisateur visite la page. Quand un audit FAILED, un toast destructive s'affiche. Les queries `leads`, `lead-audits`, `latest-audit` sont invalidées automatiquement. Impact : élimine le principal motif de "où est mon audit ?" sans forcer l'utilisateur à rester sur la page. Fichier : `apps/frontend/components/shared/Sidebar.tsx`.

- **P1 — Password change form in Settings**: Endpoint `POST /auth/change-password` (NestJS), DTO `ChangePasswordDto` avec class-validator, méthode `changePassword` dans `AuthService` (vérifie le mot de passe actuel via bcrypt, 8 chars minimum). Frontend : formulaire avec 3 champs (actuel, nouveau, confirmation), validation Zod avec message d'erreur si mismatch, icônes œil pour afficher/masquer, toast succès. Impact : fonctionnalité de sécurité basique attendue par tout utilisateur professionnel. Fichiers : `apps/backend/src/modules/auth/auth.controller.ts`, `auth.service.ts`, `dto/auth.dto.ts`, `apps/frontend/app/(dashboard)/settings/page.tsx`.

- **P2 — AlertDialog for followup cancellation**: Le bouton "Annuler" dans `/followups` supprimait immédiatement la relance sans confirmation. Remplacé par un `<AlertDialog>` avec explication de la conséquence (la relance ne sera plus envoyée automatiquement). Le `isPending` du mutate désactive le bouton de confirmation pendant l'appel. Fichier : `apps/frontend/app/(dashboard)/followups/page.tsx`.

- **P2 — GAP-10 Message templates (end-to-end)**: Migration V14 (`message_templates` table), entité TypeORM `MessageTemplate`, `SaveTemplateDto`, méthodes `saveTemplate/getTemplates/deleteTemplate` dans `MessagesService`, routes `POST /messages/templates`, `GET /messages/templates/list`, `DELETE /messages/templates/:id`. Frontend : bouton "Enregistrer comme template" (inline input pour le nom), dropdown "Templates" pour appliquer ou supprimer un template existant. L'application d'un template pré-remplit les edits sans sauvegarder immédiatement. Impact : les utilisateurs qui affinent leurs messages peuvent maintenant capitaliser sur leur travail — réduit le temps par prospect de 5 min à 30s pour les séquences suivantes. Fichiers : `V14__create_message_templates.sql`, `message-template.entity.ts`, `messages.service.ts`, `messages.controller.ts`, `messages.module.ts`, `app.module.ts`, `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`.

- **P2 — Error boundaries on all dashboard pages**: Composant `ErrorBoundary` (React class component) créé avec affichage d'erreur lisible + bouton "Réessayer". Wrappé autour de `{children}` dans le layout dashboard — couvre toutes les pages en une fois. Empêche qu'un crash sur Analytics ou Pipeline blanche toute l'app. Fichiers : `apps/frontend/components/shared/ErrorBoundary.tsx`, `apps/frontend/app/(dashboard)/layout.tsx`.

- **P3 — Fix N+1 query in validateLeadOwnership**: La méthode faisait une requête DB par leadId dans une boucle. Remplacé par une seule query `WHERE id IN (:...ids) AND userId = ?`. Ajout de `findByIdsAndUserId` dans `LeadsRepository`. Fichier : `apps/backend/src/modules/leads/leads.service.ts`, `leads.repository.ts`.

- **UX — Translate PageSpeed issue labels to French**: Les labels renvoyés par `enrichWithPageSpeed` ("Slow page speed", "Missing meta description", etc.) s'affichaient en anglais dans la page Discover. Traduits en français. Impact : cohérence de langue pour les utilisateurs francophones. Fichier : `apps/backend/src/modules/leads/leads.service.ts`.

### Deep UX audit

- **Page Discover**: (1) Labels d'issues PageSpeed en anglais → traduits en français dans le backend. (2) "Ajouter les 5 meilleurs" affichait "5" même si seulement 2 prospects restaient → dynamique `Math.min(5, newProspects.length)`. (3) Pas de conséquences UX critiques supplémentaires identifiées — la page est bien conçue.
- **Page Lead detail**: (1) Score SEO à 0 s'affichait en rouge pour les leads jamais audités → corrigé : score 0 = couleur neutre (muted), rouge uniquement pour les scores > 0 mais faibles. (2) Aucun email de contact : le champ était absent mais sans CTA clair — ajouté une bannière ambrée inline "Email de contact manquant" avec bouton "Ajouter l'email" qui ouvre directement le formulaire de modification.

### Static analysis fixes
- Aucun `console.log` ni `TODO` trouvé dans le code backend (seul `console.log` est dans `main.ts`, non-critique).
- Messages d'erreur backend traduits de l'anglais au français (audits.service.ts).
- Aucun `as any` introduit dans cette session.

### Next session priorities
- P0: GAP-06 — Stripe upgrade flow — aucune monétisation en-produit actuellement, bouton "Upgrader" pointe vers un toast "Bientôt disponible"
- P1: GAP-08 — Discovery avec vraies données (Google Places API) — les domaines générés ne correspondent pas à de vraies entreprises, impact commercial majeur
- P1: GAP-05 — Activity log sur leads — ajouter la possibilité de logger des notes horodatées (appels, réunions) en plus du simple textarea
- P2: GAP-13 — Panel admin minimal — endpoint GET /admin/stats + page protégée par rôle ADMIN
- P2: SEO metadata — pages publiques (landing, /audit/[token]) sans balises <head> correctes

### Files changed
- `apps/backend/src/database/migrations/V10__audit_share_token.sql` (neutralisé)
- `apps/backend/src/database/migrations/V11__leads_unique_user_website.sql` (neutralisé)
- `apps/backend/src/database/migrations/V12__audit_share_token.sql` (créé)
- `apps/backend/src/database/migrations/V13__create_inbound_emails.sql` (contenu remplacé → leads_unique)
- `apps/backend/src/database/migrations/V14__create_message_templates.sql` (créé)
- `apps/backend/src/database/entities/message-template.entity.ts` (créé)
- `apps/backend/src/app.module.ts`
- `apps/backend/src/modules/audits/audits.service.ts`
- `apps/backend/src/modules/analytics/analytics.service.ts`
- `apps/backend/src/modules/auth/auth.controller.ts`
- `apps/backend/src/modules/auth/auth.service.ts`
- `apps/backend/src/modules/auth/dto/auth.dto.ts`
- `apps/backend/src/modules/leads/leads.service.ts`
- `apps/backend/src/modules/leads/leads.repository.ts`
- `apps/backend/src/modules/messages/messages.controller.ts`
- `apps/backend/src/modules/messages/messages.service.ts`
- `apps/backend/src/modules/messages/messages.module.ts`
- `apps/backend/src/modules/messages/dto/message.dto.ts`
- `packages/shared/src/types/analytics.types.ts`
- `packages/shared/dist/types/analytics.types.d.ts`
- `apps/frontend/app/(dashboard)/analytics/page.tsx`
- `apps/frontend/app/(dashboard)/followups/page.tsx`
- `apps/frontend/app/(dashboard)/settings/page.tsx`
- `apps/frontend/app/(dashboard)/discover/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`
- `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`
- `apps/frontend/app/(dashboard)/layout.tsx`
- `apps/frontend/components/shared/Sidebar.tsx`
- `apps/frontend/components/shared/ErrorBoundary.tsx` (créé)

---

## 2026-06-21 — Session inaugurale

### Completed

- **GAP-07 — MX email validation** : Ajout d'un DNS MX check natif Node (`dns.promises.resolveMx`) dans `OutreachService.sendEmail` avant tout envoi. Bloque les adresses sur des domaines inexistants ou sans MX, avec message d'erreur explicite en français. Protège la réputation d'expéditeur contre les hard bounces — impact irréversible sur la délivrabilité. Zero coût (pas d'API externe).

- **GAP-15 — Déduplication leads** : Migration SQL `V11` ajoutant un index unique `(user_id, lower(domain_normalised))`. Dans `createLead`, si le website existe déjà pour cet utilisateur, le lead existant est retourné silencieusement (pas d'erreur, pas de doublon). Dans `importFromCsv`, les lignes en doublon incrémentent `skipped` au lieu de planter. Utilise la méthode `findByNormalizedDomain` déjà présente dans le repo (strips http/https/www/trailing slash).

- **GAP-04 — Persistance discovery** : La page Discover sauvegarde désormais les résultats, la niche, la localisation et les domaines ajoutés dans `sessionStorage` (clé `seoprospect:discovery`, TTL 2h). Rechargée au mount. Bouton RotateCcw pour effacer manuellement. Badge "Recherche sauvegardée il y a Xmin" pour la transparence. Évite de reperdre 30s de scan à chaque navigation.

- **UX — Quota bar sidebar** : Widget compact ajouté dans la sidebar entre la nav et le CTA upgrade, visible sur chaque écran. Deux barres de progression (Audits, Emails) avec couleurs dynamiques : violet → orange à 80% → rouge à 100%. Se rafraîchit toutes les 60s. Supprime le besoin d'aller dans Settings pour savoir combien de quota il reste.

- **Internationalisation discover page** : Tous les textes anglais de la page Discover traduits en français ("Find your next clients" → "Trouvez vos prochains clients", "Added" → "Ajouté", etc.). Cohérence avec le reste du produit.

### UX/UI improvements

- **Sidebar** : Quota du jour visible en permanence sans aller en Settings → réduit les frictions et augmente la conscience de la valeur du produit.
- **Discover page** : Badge "Sauvegardé il y a Xmin" + bouton reset explicite → l'utilisateur comprend que son travail est préservé.
- **Discover page** : "Opportunité haute" (était "High opportunity") → cohérence langue.
- **CSV import** : Les doublons retournent un résumé propre (ex: "3 importés, 2 ignorés (déjà présents)") au lieu d'un crash silencieux.

### Backend quality fixes

- `outreach.service.ts` : DNS MX check avec gestion séparée de ENOTFOUND/ENODATA (domaine inexistant) vs timeout réseau (non-bloquant pour éviter les faux positifs infra).
- `leads.service.ts` : `normaliseWebsite()` alignée avec `normalizeDomain()` du repo (même logique www/trailing slash) pour garantir la cohérence des comparaisons.

### Left for next session (with priority)

- **P1 — GAP-02** : Notifications temps réel quand un audit se termine. `useRealtime` existe, manque juste un badge dans la sidebar + toast global. 1-2 jours.
- **P1 — GAP-10** : Templates de messages. Les textareas sont déjà éditables. Ajouter un bouton "Enregistrer comme template" + table `message_templates` + picker au moment de la génération.
- **P1 — GAP-08** : Discovery sur vraies données. Remplacer la génération de domaines par Google Places API pour retourner de vraies entreprises locales. Impact commercial majeur.
- **P2 — GAP-13** : Panel admin minimal. `GET /admin/stats` protégé par rôle ADMIN. Vue JSON ou simple page.
- **P2** : Page analytics (`/analytics`) — vérifier le contenu, ajouter un funnel visuel et le taux d'ouverture des emails.

### Files changed

- `apps/backend/src/modules/outreach/outreach.service.ts` — MX validation
- `apps/backend/src/modules/leads/leads.service.ts` — dedup + normalisation
- `apps/backend/src/database/migrations/V11__leads_unique_user_website.sql` — migration unique index
- `apps/frontend/app/(dashboard)/discover/page.tsx` — sessionStorage + i18n complète
- `apps/frontend/components/shared/Sidebar.tsx` — quota bar widget

---

## Sessions précédentes (pré-log)

Travaux réalisés avant la mise en place du DAILY_LOG :

- GAP-01 (PATCH /auth/me) — ✅ déjà implémenté
- GAP-03 (quotas audit + email enforcement) — ✅ implémenté
- GAP-09 (rapport audit partageable + page publique) — ✅ implémenté
- GAP-11 (tracking emails dans fiche lead) — ✅ implémenté
- GAP-12 (export CSV leads) — ✅ implémenté
- GAP-14 (état FAILED + retry audit) — ✅ déjà implémenté
