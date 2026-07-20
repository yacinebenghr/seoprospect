# PRODUCT GAPS — SEOProspect

Analyse PM senior réalisée le 2026-06-02.

---

## Contexte produit

SEOProspect est un outil de prospection outbound B2B pour des agences SEO. Le workflow cible est :
**Découvrir des prospects → Auditer leur SEO → Générer un email personnalisé → Envoyer + suivre les relances → Convertir en client.**

Le produit couvre ce workflow de bout en bout. Les gaps ci-dessous sont classés par impact business.

---

## 1. RÉTENTION ET ENGAGEMENT

---

### GAP-01 — Endpoint `PATCH /auth/me` inexistant (profil non modifiable)

**Problème** : La page Settings appelle `api.patch('/auth/me', data)` — cet endpoint n'est **pas implémenté** dans le backend. Toute tentative de mise à jour du profil échoue silencieusement (la mutation échoue, un toast d'erreur générique s'affiche). Les utilisateurs ne peuvent pas modifier leur nom ou email.

**Priorité** : Haute  
**Effort** : Faible (< 1 semaine)

**Suggestion d'implémentation** : Ajouter `PATCH /auth/me` dans `AuthController` avec un `UpdateProfileDto { fullName?: string; email?: string }`. Vérifier l'unicité email si modifié. 3 heures de dev.

---

### GAP-02 — Aucune notification en temps réel

**Problème** : Quand un audit se termine (30-60 secondes), l'utilisateur ne reçoit aucune notification. Il doit rester sur la page ou rafraîchir manuellement. Le polling existe (refetchInterval 3s) mais uniquement si l'onglet audit est ouvert. Si l'utilisateur lance un audit depuis la liste des leads et navigue ailleurs, il ne sait pas quand c'est prêt.

**Priorité** : Haute  
**Effort** : Moyen (1-3 semaines)

**Suggestion** : Supabase Realtime est déjà intégré (`useRealtime` hook existe). Il manque juste un système de toast/badge dans la Sidebar qui écoute les changements de statut d'audit. Pas besoin d'un vrai système de notifications — un badge `(1)` sur "Leads" et un toast suffisent. 2-3 jours.

---

### GAP-03 — Système de quotas défini mais jamais appliqué

**Problème** : Les champs `auditQuotaDaily` (10) et `emailQuotaDaily` (30) existent sur le modèle `User` et sont affichés dans les Settings, mais **aucun service ne les vérifie** avant de lancer un audit ou d'envoyer un email. Les utilisateurs FREE peuvent lancer des centaines d'audits par jour gratuitement.

**Priorité** : Haute  
**Effort** : Moyen (1-3 semaines)

**Suggestion** : Créer un `QuotaService` qui compte les actions du jour (`COUNT WHERE created_at >= TODAY`) et retourne 429 si dépassé. Ajouter un middleware sur `POST /audits/run` et `POST /outreach/send`. Afficher la consommation dans le dashboard. Ce gap est critique pour la monétisation.

---

### GAP-04 — Aucune persistance des recherches de prospection

**Problème** : Les résultats de la page Discover disparaissent à chaque navigation. Si l'utilisateur trouve 12 prospects intéressants mais n'a le temps d'en ajouter que 3, il doit relancer la recherche. Impossible de retrouver une recherche passée.

**Priorité** : Moyenne  
**Effort** : Faible (< 1 semaine)

**Suggestion** : Stocker les résultats de discovery dans `sessionStorage` côté client (solution immédiate) ou créer une table `discovery_sessions` en base (solution pérenne permettant de re-voir les prospects non ajoutés).

---

### GAP-05 — Pas de notes/activité sur les leads

**Problème** : Le champ `notes` existe mais c'est un simple textarea éditable. Il n'y a pas de log d'activité (appels, réunions, contexte), pas de tags, pas de commentaires horodatés. Les commerciaux qui utilisent l'outil pour plusieurs clients simultanément perdent le contexte.

**Priorité** : Moyenne  
**Effort** : Moyen (1-3 semaines)

---

## 2. CONVERSION ET MONÉTISATION

---

### GAP-06 — Pas de flow d'upgrade en-produit

**Problème** : Le plan est affiché dans les Settings (`FREE`, `STARTER`, `PRO`, `AGENCY`) mais il n'y a aucun bouton "Upgrade", aucune page de pricing en-produit, aucun paywall contextuel. Quand un utilisateur veut passer à un plan supérieur, il n'a aucun chemin dans l'UI.

**Priorité** : Haute  
**Effort** : Élevé (> 3 semaines)

**Suggestion** : Intégrer Stripe. Afficher un banner upgrade quand l'utilisateur approche des limites de quota. Les plans sont déjà définis (`FREE`, `STARTER`, `PRO`, `AGENCY`) — il manque uniquement le lien avec Stripe et la mise à jour du `planType` dans la DB.

---

### GAP-07 — Email envoyé sans vérification de l'adresse

**Problème** : `sendEmail` dans `OutreachService` envoie directement via SendGrid sans valider que `contactEmail` est une adresse syntaxiquement et MX-valide. Les bounces durs (domaine inexistant) dégradent le domain reputation de l'expéditeur, ce qui est irréversible.

**Priorité** : Haute  
**Effort** : Faible (< 1 semaine)

**Suggestion** : Ajouter une vérification MX simple (DNS lookup) avant envoi. Des services comme Hunter.io ou ZeroBounce offrent une API d'email verification. Même une simple regex + MX check via `dns.promises.resolveMx()` (natif Node) couvrirait 90% des cas sans coût.

---

### GAP-08 — Discovery basée sur des patterns de noms (pas de vraies données)

**Problème** : L'outil génère des domaines en combinant des préfixes/suffixes (`bestplumber.com`, `londonplumbers.net`...) et appelle PageSpeed dessus. La plupart de ces domaines n'existent pas. Le taux de "hits" réels est très faible. Ce n'est pas de la vraie prospection — c'est de la génération aléatoire.

**Priorité** : Haute  
**Effort** : Élevé (> 3 semaines)

**Suggestion** : Remplacer par des vraies sources de données :
- **Google Maps / Places API** : retourne de vraies entreprises locales avec site web (idéal pour le cas d'usage local)
- **CommonCrawl / DataForSEO** : accès à des millions de domaines indexés avec leur niche
- **Apollo.io / Hunter.io API** : données B2B enrichies

À défaut, ajouter un mode "scanner URL" — l'utilisateur colle une liste de domaines qu'il a trouvés ailleurs, et l'outil fait l'audit.

---

### GAP-09 — Pas de modèle de partage / rapport client

**Problème** : Une agence SEO produit un rapport d'audit pour convaincre un prospect. Aujourd'hui, le seul moyen de partager l'audit est une capture d'écran. Il n'y a pas de lien public partageable, pas d'export PDF, pas de mode présentation.

**Priorité** : Haute  
**Effort** : Moyen (1-3 semaines)

**Suggestion** : Générer un token signé (`/reports/[token]`) qui donne accès en lecture seule à la page d'audit d'un lead. Pas besoin de compte. C'est un énorme levier commercial — l'agence peut envoyer le rapport en pièce jointe de l'email de prospection.

---

## 3. DIFFÉRENCIATION CONCURRENTIELLE

---

### GAP-10 — Bibliothèque de messages / templates

**Problème** : Chaque génération de message crée un nouveau message en base, mais les utilisateurs ne peuvent pas sauvegarder un message qu'ils ont retouché manuellement comme "template" pour le réutiliser. Les messages générés sont en lecture seule dans l'UI (Textarea readOnly).

**Priorité** : Moyenne  
**Effort** : Faible (< 1 semaine)

**Suggestion** : Rendre les Textareas éditables (`readOnly` → `false`) avec un bouton "Save as template". Créer une table `message_templates` liée au user. Permettre de choisir un template existant plutôt que de regénérer.

---

### GAP-11 — Aucune visibilité sur les emails ouverts / cliqués

**Problème** : SendGrid envoie des events webhook (open, click, bounce) — une table `email_logs` existe pour les recevoir. Mais **ces données ne sont exposées nulle part dans l'UI**. L'utilisateur ne sait pas si son email a été ouvert.

**Priorité** : Haute  
**Effort** : Faible (< 1 semaine)

**Suggestion** : Afficher un badge "Opened", "Clicked" sur chaque ligne d'outreach dans la page messages/[id] et dans la liste des leads. Les données sont déjà là — il manque uniquement l'affichage. 1 journée de dev.

---

### GAP-12 — Export CSV absent

**Problème** : L'import CSV existe mais l'export non. Une agence qui veut sortir ses données (pour CRM, reporting, backup) ne peut pas. C'est un frein à l'adoption pour les équipes qui ont déjà des process Excel/CRM.

**Priorité** : Moyenne  
**Effort** : Faible (< 1 semaine)

**Suggestion** : Ajouter `GET /leads/export?format=csv` avec les mêmes filtres que la liste. Côté frontend, un bouton "Export" dans la page leads.

---

## 4. SCALABILITÉ ET OPÉRATIONS

---

### GAP-13 — Aucun panel d'administration

**Problème** : Il n'existe aucune interface pour qu'un admin puisse :
- Voir tous les utilisateurs et leur activité
- Modifier les quotas d'un utilisateur
- Voir l'état de la workflow queue (jobs FAILED, DEAD)
- Monitorer les coûts Claude API (tokens consommés)

**Priorité** : Moyenne  
**Effort** : Élevé (> 3 semaines)

**Suggestion** : À court terme, ajouter quelques endpoints `GET /admin/stats` protégés par un rôle `ADMIN`. L'UI peut être minimal (même un simple JSON rendu en HTML). À moyen terme, intégrer un outil comme AdminJS ou Retool.

---

### GAP-14 — Aucune gestion d'erreur visible sur les audits qui échouent

**Problème** : Quand un audit passe en statut `FAILED` (erreur Claude API, timeout PageSpeed), aucun message d'erreur n'est affiché à l'utilisateur. La page audit montre juste... le spinner indéfiniment, ou rien. L'utilisateur ne sait pas pourquoi l'audit a échoué ni comment le relancer.

**Priorité** : Haute  
**Effort** : Faible (< 1 semaine)

**Suggestion** :
1. Afficher un état "Audit failed" avec bouton "Retry" dans la page `leads/[id]/audit` quand `status === 'FAILED'`
2. Stocker `lastError` dans l'entité `Audit` (comme dans `WorkflowQueue`) pour pouvoir afficher un message utile

---

### GAP-15 — Pas de gestion de duplicates de leads

**Problème** : Si un utilisateur importe un CSV avec des domaines déjà en base, ou découvre un prospect déjà ajouté (la Discovery marque `alreadyAdded` mais uniquement pour la session courante), des doublons sont créés silencieusement. La contrainte d'unicité `website` n'existe pas au niveau de la DB par utilisateur.

**Priorité** : Moyenne  
**Effort** : Faible (< 1 semaine)

**Suggestion** : Ajouter une contrainte unique `(user_id, website)` en base (migration SQL). Gérer le conflit dans `createLead` et `importFromCsv` en retournant le lead existant plutôt qu'une erreur.

---

## Récapitulatif priorisé

| ID | Fonctionnalité | Priorité | Effort | Impact business | Statut |
|----|----------------|----------|--------|-----------------|--------|
| GAP-01 | Endpoint PATCH /auth/me manquant | Haute | Faible | Rétention (bug bloquant) | ✅ Fait |
| GAP-03 | Système de quotas non appliqué | Haute | Moyen | Monétisation critique | ✅ Fait |
| GAP-06 | Flow d'upgrade Stripe absent | Haute | Élevé | Revenus | ✅ Fait 2026-07-03 (checkout + portail + webhook idempotent ; E2E avec clés de test restant à exécuter) |
| GAP-09 | Rapport audit partageable | Haute | Moyen | Conversion & différenciation | ✅ Fait |
| GAP-11 | Tracking ouvertures emails affiché | Haute | Faible | Rétention (data déjà dispo) | ✅ Fait |
| GAP-14 | État FAILED visible + retry | Haute | Faible | Rétention (UX bloquante) | ✅ Fait |
| GAP-07 | Validation email avant envoi | Haute | Faible | Délivrabilité | ✅ Fait 2026-06-21 (MX check natif) |
| GAP-02 | Notifications temps réel | Haute | Moyen | Rétention | ✅ Fait 2026-06-22 (toast + badge sidebar via useRealtime) |
| GAP-08 | Discovery sur vraies données | Haute | Élevé | Différenciation core | ✅ Fait 2026-07-01 (Google Places API + scanner URL ; E2E avec vraie clé restant à exécuter) |
| GAP-10 | Bibliothèque de templates | Moyenne | Faible | Rétention | ✅ Fait 2026-06-22 |
| GAP-12 | Export CSV | Moyenne | Faible | Adoption | ✅ Fait (filtres inclus 2026-07-01) |
| GAP-04 | Persistance searches discovery | Moyenne | Faible | UX | ✅ Fait 2026-06-21 (sessionStorage 2h) |
| GAP-15 | Déduplication leads | Moyenne | Faible | Intégrité données | ✅ Fait 2026-06-21 |
| GAP-05 | Notes/activité sur leads | Moyenne | Moyen | Rétention | ✅ Fait 2026-06-23/24 (activity log + tags) |
| GAP-13 | Panel admin | Moyenne | Élevé | Ops | ✅ Fait 2026-06-23/24 (stats + page /admin) |

> **État au 2026-07-04 : les 15 gaps initiaux sont couverts.** Restent des dettes de validation (tests E2E Stripe et Google Places avec de vraies clés, `pnpm install` pour nodemailer) — voir DAILY_LOG.md, section "Next session priorities".

---

## Quick wins recommandés (< 1 semaine chacun)

1. **GAP-01** : Ajouter `PATCH /auth/me` (3h) — le formulaire existe déjà, juste le backend manque
2. **GAP-11** : Afficher les tracking emails (1 jour) — les données sont en base, juste l'affichage manque
3. **GAP-14** : État FAILED + retry button (1 jour) — améliore drastiquement l'expérience post-erreur
4. **GAP-07** : MX validation email (2h) — protège la délivrabilité, gratuit (DNS natif Node)
5. **GAP-12** : Export CSV (4h) — demandé par tous les utilisateurs agences
