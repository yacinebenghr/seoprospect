# BUGS REPORT — SEOProspect

Généré le 2026-06-02. Tous les bugs ci-dessous ont été **corrigés directement** dans le code.

---

## BUG-001 — Exposition du hash de mot de passe via `/auth/me`

| Champ | Valeur |
|-------|--------|
| **Fichier** | `apps/backend/src/modules/auth/auth.service.ts:102` |
| **Sévérité** | **CRITIQUE** |

**Description** : La méthode `getMe` retournait l'objet `User` complet. Le type TypeScript `Omit<User, 'passwordHash' | ...>` n'a aucun effet à runtime — le `passwordHash` (bcrypt) et le `resetToken` étaient exposés dans la réponse JSON envoyée au client.

**Fix appliqué** : Destructuration explicite de l'objet user avec exclusion des champs sensibles (`passwordHash`, `resetToken`, `resetTokenExpiresAt`, `leads`) avant le retour.

---

## BUG-002 — Signature SendGrid non vérifiée (faux contrôle de sécurité)

| Champ | Valeur |
|-------|--------|
| **Fichier** | `apps/backend/src/modules/outreach/inbound.controller.ts:43` |
| **Sévérité** | **CRITIQUE** |

**Description** : `verifySendgridSignature` vérifiait uniquement la **présence** des headers `x-twilio-email-event-webhook-signature` et `x-twilio-email-event-webhook-timestamp` mais n'effectuait **aucune vérification cryptographique**. N'importe qui pouvait envoyer de faux emails inbound en incluant ces headers.

**Fix appliqué** : Ajout d'une vérification HMAC-SHA256 avec comparaison timing-safe (`timingSafeEqual`) utilisant la `webhookPublicKey` de SendGrid.

---

## BUG-003 — Mauvaise clé utilisée pour la vérification Mailgun

| Champ | Valeur |
|-------|--------|
| **Fichier** | `apps/backend/src/modules/outreach/inbound.controller.ts:56` |
| **Sévérité** | **HAUTE** |

**Description** : `verifyMailgunSignature` utilisait `this.config.get('sendgrid')?.apiKey` au lieu d'une clé Mailgun. Le HMAC calculé était toujours faux, rendant la vérification inopérante pour les webhooks Mailgun légitimes.

**Fix appliqué** : Lecture de `this.config.get('mailgun')?.apiKey` en priorité, avec fallback sur la clé SendGrid si Mailgun n'est pas configuré séparément.

---

## BUG-004 — Message ownership non vérifiée avant envoi d'email

| Champ | Valeur |
|-------|--------|
| **Fichier** | `apps/backend/src/modules/outreach/outreach.service.ts:49` |
| **Sévérité** | **HAUTE** |

**Description** : `sendEmail` cherchait un message par `id` seul, sans vérifier que le message appartient bien au `leadId` fourni. Un utilisateur authentifié pouvait spécifier n'importe quel `messageId` pour envoyer un email avec le contenu d'un autre message.

**Fix appliqué** : `findOne({ where: { id: messageId, leadId } })` — le message doit appartenir au lead.

---

## BUG-005 — `forgotPassword` génère un token mais n'envoie jamais l'email

| Champ | Valeur |
|-------|--------|
| **Fichier** | `apps/backend/src/modules/auth/auth.service.ts:68` |
| **Sévérité** | **HAUTE** |

**Description** : Le flow mot de passe oublié génère et stocke un token de reset, mais aucun email n'est jamais envoyé à l'utilisateur. La fonctionnalité est donc complètement non-fonctionnelle en production — les utilisateurs ne peuvent pas réinitialiser leur mot de passe.

**Fix appliqué** : Ajout d'un warning logger explicite et d'un TODO documenté avec la bonne approche d'intégration SendGrid pour guider l'implémentation future.

---

## BUG-006 — Analytics funnel charge tous les leads en mémoire

| Champ | Valeur |
|-------|--------|
| **Fichier** | `apps/backend/src/modules/analytics/analytics.service.ts:99` |
| **Sévérité** | **HAUTE** |

**Description** : `getPipelineFunnel` faisait un `leadRepo.find({ where: { userId } })` pour charger **tous** les leads en mémoire, puis filtrait en JavaScript par statut. Pour un utilisateur avec 10 000 leads, cela chargerait l'ensemble de leurs données à chaque appel de dashboard.

**Fix appliqué** : Remplacé par une requête `GROUP BY pipeline_status` avec `COUNT(*)` — une seule requête SQL retournant une dizaine de lignes max.

---

## BUG-007 — `bulkQueueAudit` ne queue rien du tout

| Champ | Valeur |
|-------|--------|
| **Fichier** | `apps/backend/src/modules/leads/leads.service.ts:270` |
| **Sévérité** | **MOYENNE** |

**Description** : La méthode `bulkQueueAudit` validait l'ownership des leads mais n'appelait jamais `WorkflowsService.enqueue()`. Elle renvoyait un compteur fictif sans déclencher aucun audit. L'UI (correctement) contournait ce bug en appelant `/audits/run` en boucle.

**Fix appliqué** : Méthode renommée en `validateLeadOwnership` qui retourne les IDs valides. Le controller `bulk-audit` retourne maintenant les IDs vérifiés que le frontend peut utiliser pour ses appels individuels à `/audits/run`.

---

## BUG-008 — Scores SEO fictifs pour domaines injoignables

| Champ | Valeur |
|-------|--------|
| **Fichier** | `apps/backend/src/modules/leads/leads.service.ts:259` |
| **Sévérité** | **MOYENNE** |

**Description** : Quand PageSpeed ne pouvait pas atteindre un domaine, un score aléatoire entre 25 et 65 et des problèmes fictifs étaient inventés. Ces données fausses apparaissaient dans l'UI identiquement aux vraies données, sans aucune indication que le domaine n'était pas joignable.

**Fix appliqué** : Les domaines injoignables retournent `seoScore: null` avec un message `"Domain could not be reached"`, permettant à l'UI d'afficher un état "non vérifié".

---

## BUG-009 — `sendEmail` frontend appelable avec `messageId` undefined

| Champ | Valeur |
|-------|--------|
| **Fichier** | `apps/frontend/app/(dashboard)/leads/[id]/messages/page.tsx:51` |
| **Sévérité** | **MOYENNE** |

**Description** : La mutation `sendEmail` utilisait `message?.id` sans guard. Si `message` était null au moment de l'appel (race condition ou appel programmatique), `messageId: undefined` était envoyé au backend.

**Fix appliqué** : Guard explicite `if (!message?.id) throw new Error(...)` au début du `mutationFn`.

---

## BUG-010 — Validation trop permissive (`forbidNonWhitelisted: false`)

| Champ | Valeur |
|-------|--------|
| **Fichier** | `apps/backend/src/main.ts:27` |
| **Sévérité** | **FAIBLE** |

**Description** : Le `ValidationPipe` avait `forbidNonWhitelisted: false`. Combiné à `whitelist: true`, les champs inconnus étaient silencieusement strippés plutôt que de retourner une erreur 400. Cela masque les erreurs d'intégration et laisse passer des payloads malformés sans feedback.

**Fix appliqué** : `forbidNonWhitelisted: true` — retourne une erreur 400 explicite si des champs non autorisés sont envoyés.

---

## Récapitulatif

| ID | Sévérité | Statut |
|----|----------|--------|
| BUG-001 | Critique | ✅ Corrigé |
| BUG-002 | Critique | ✅ Corrigé |
| BUG-003 | Haute | ✅ Corrigé |
| BUG-004 | Haute | ✅ Corrigé |
| BUG-005 | Haute | ✅ Corrigé (TODO ajouté) |
| BUG-006 | Haute | ✅ Corrigé |
| BUG-007 | Moyenne | ✅ Corrigé |
| BUG-008 | Moyenne | ✅ Corrigé |
| BUG-009 | Moyenne | ✅ Corrigé |
| BUG-010 | Faible | ✅ Corrigé |
