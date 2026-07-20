# IMPROVEMENTS — SEOProspect

Généré le 2026-06-02. Toutes les modifications ci-dessous ont été **appliquées directement**.

---

## IMP-001 — Index de base de données manquants

**Fichiers modifiés** :
- `apps/backend/src/database/entities/lead.entity.ts`
- `apps/backend/src/database/entities/workflow-queue.entity.ts`

**Modification** : Ajout de `@Index` TypeORM sur les colonnes les plus interrogées :
- `leads` : `(user_id)`, `(user_id, pipeline_status)`, `(contact_email)`
- `workflow_queue` : `(status, next_attempt_at)`

**Pourquoi** : Sans ces index, toute requête `WHERE userId = ?` (présente dans ~80% des endpoints) effectuait un full table scan. Le scheduler qui tourne toutes les 30 secondes cherche `WHERE status = 'PENDING' AND next_attempt_at <= NOW()` — critique pour la performance.

**Gain attendu** : Performance (réduction de 90%+ des temps de requête une fois le volume de données croissant).

> Note : Ces index sont déclarés via décorateurs TypeORM. Pour les refléter en base, ajouter une migration SQL ou activer `synchronize: true` en dev.

---

## IMP-002 — Suppression de dead code dans LeadsRepository

**Fichier modifié** : `apps/backend/src/modules/leads/leads.repository.ts`

**Modification** : Suppression de `findAllByUserIdForKanban(userId)` — méthode jamais appelée. `PipelineService.getKanban()` utilise directement `leadRepo.find()` sans passer par ce repository custom.

**Pourquoi** : Dead code induisant en erreur les développeurs qui pourraient croire que c'est le point d'entrée standard pour le kanban.

**Gain attendu** : Maintenabilité.

---

## IMP-003 — Simplification de l'accès config dans DirectProcessorService

**Fichier modifié** : `apps/backend/src/modules/workflows/direct-processor.service.ts`

**Modification** : Remplacé `this.config.get<AppConfig['claude']>('claude' as keyof AppConfig)?.apiKey` par `this.config.get('claude', { infer: true })?.apiKey` — pattern standard NestJS ConfigService avec inférence de type.

**Pourquoi** : Le pattern précédent contournait le système de types via un cast inutile `as keyof AppConfig`, rendant le code moins lisible et potentiellement cassant si les types changent.

**Gain attendu** : Lisibilité, type-safety.

---

## IMP-004 — Funnel analytics : GROUP BY SQL au lieu d'un tri JavaScript

**Fichier modifié** : `apps/backend/src/modules/analytics/analytics.service.ts`

**Modification** : `getPipelineFunnel` utilise maintenant une requête `GROUP BY pipeline_status` avec `COUNT(*)` au lieu de charger tous les leads en mémoire et de filtrer en JS.

**Pourquoi** : L'ancienne implémentation chargeait potentiellement des milliers d'objets `Lead` complets en mémoire pour un simple comptage. La nouvelle requête retourne ~11 lignes max.

**Gain attendu** : Performance critique (réduction O(n) → O(1) en mémoire).

---

## IMP-005 — Gestion d'erreur silencieuse sur la query timeline

**Fichier modifié** : `apps/frontend/app/(dashboard)/leads/[id]/page.tsx`

**Modification** : La query `timeline` utilisait `await api.get(...)` sans `.catch()`. Une erreur 404 ou réseau causait un crash silencieux de la query, laissant l'état indéfini dans React Query. Ajout d'un `.catch(() => ({ data: [] }))` et validation `Array.isArray` sur la réponse.

**Pourquoi** : Le composant rendait `timeline && timeline.length > 0` — si la query échouait, `timeline` restait `undefined` et aucun feedback n'était donné à l'utilisateur.

**Gain attendu** : Robustesse, UX.

---

## IMP-006 — Méthode `bulkQueueAudit` renommée et corrigée

**Fichiers modifiés** :
- `apps/backend/src/modules/leads/leads.service.ts`
- `apps/backend/src/modules/leads/leads.controller.ts`

**Modification** : `bulkQueueAudit` qui ne faisait rien (validait sans queuer) a été renommée `validateLeadOwnership` avec une interface claire : retourne les IDs valides appartenant à l'user. Le controller `/leads/bulk-audit` retourne maintenant `{ validated, leadIds }` que le frontend peut utiliser avant d'appeler `/audits/run`.

**Pourquoi** : L'ancienne méthode avait un comportement trompeur — elle renvoyait `{ queued: N }` sans jamais queuer. Le frontend contournait ce bug en appelant `/audits/run` directement, ce qui est le bon pattern.

**Gain attendu** : Correction d'un contrat d'API mensonger, maintenabilité.

---

## IMP-007 — Guard explicite avant envoi d'email (frontend)

**Fichier modifié** : `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx`

**Modification** : Ajout d'un guard `if (!message?.id) throw new Error(...)` dans le `mutationFn` de `sendEmail`. Le bouton "Send First Email" est affiché uniquement quand `message` existe, mais la mutation pouvait être appelée programmatiquement avec `message = null`.

**Pourquoi** : Sans ce guard, `messageId: undefined` était envoyé au backend qui retournait une 404, sans message d'erreur clair pour l'utilisateur.

**Gain attendu** : Robustesse, UX.

---

## IMP-008 — Suppression des scores SEO fictifs pour domaines injoignables

**Fichier modifié** : `apps/backend/src/modules/leads/leads.service.ts`

**Modification** : Quand PageSpeed ne peut pas atteindre un domaine, retour de `seoScore: null` avec `issues: ['Domain could not be reached']` au lieu d'un score aléatoire entre 25 et 65.

**Pourquoi** : Les faux scores (données inventées) se mélangeaient aux vrais scores sans distinction dans l'UI, induisant en erreur sur la qualité SEO réelle des prospects.

**Gain attendu** : Intégrité des données, confiance utilisateur.

---

## IMP-009 — `forbidNonWhitelisted: true` sur le ValidationPipe

**Fichier modifié** : `apps/backend/src/main.ts`

**Modification** : `forbidNonWhitelisted: false` → `true`.

**Pourquoi** : Avec `false`, les champs inconnus étaient silencieusement strippés. Les erreurs d'intégration (mauvais nom de champ côté client) passaient sans erreur. Avec `true`, le backend retourne une 400 explicite, facilitant le debug.

**Gain attendu** : Developer experience, détection d'erreurs d'intégration précoce.

---

## Améliorations recommandées non appliquées (effort > scope actuel)

### Tests unitaires manquants
Les parties critiques suivantes n'ont aucun test :
- `AuthService` (signup, login, password reset)
- `DirectProcessorService` (parsing JSON Claude, logique d'audit)
- `WorkflowQueue.scheduleNextAttempt()` (logique de backoff exponentiel)
- `LeadsRepository.findAllWithFilters()` (logique de filtrage)

**Recommandation** : Ajouter des tests Jest pour ces services avec mocking des repositories TypeORM. Effort estimé : 2-3 jours.

### Rate limiting absent
Aucun rate limiting sur les endpoints publics (`/auth/signup`, `/auth/login`, `/inbound/*`). Expose le service à des attaques brute-force et DoS.

**Recommandation** : Intégrer `@nestjs/throttler` avec des règles spécifiques :
- `/auth/login` : 5 req/min par IP
- `/auth/signup` : 3 req/min par IP
- `/inbound/*` : 100 req/min par IP

### Refresh token absent
Le JWT a une expiration de 7 jours sans mécanisme de révocation. En cas de vol de token, l'attaquant a accès pendant 7 jours.

**Recommandation** : Implémenter un refresh token pattern ou réduire l'expiration du JWT à 1h avec un refresh token stocké côté serveur.

### Pagination sur `/analytics/dashboard`
Les métriques dashboard font 9 requêtes SQL séquentielles (en réalité parallèles via `Promise.all` — c'est bon). Mais il n'y a pas de cache — chaque rechargement de page refait 9 requêtes.

**Recommandation** : Cache Redis ou cache HTTP de 60 secondes sur le dashboard.
