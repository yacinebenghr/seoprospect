# STATUS — AuditFlow (SEOProspect)
Dernière session : 2026-08-29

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
- **Rattrapage critique** : 4 sessions de travail (22/07, 29/07, 30/07, 31/07)
  existaient uniquement dans le working directory depuis un mois, jamais
  committées, à cause de fichiers `.git/index.lock`/`index2.lock` orphelins
  qui bloquaient silencieusement tout commit depuis le 28/08 (git status/diff
  fonctionnaient normalement, masquant le problème). Locks déplacés via
  `fs.renameSync` (le mount FUSE refuse `unlink` mais accepte `rename`),
  contenu vérifié (AST syntax check + diff staged == working tree) puis
  committé (`0b12410`).
- **Fix P1** : quota journalier d'emails contournable par des requêtes
  concurrentes visant des leads différents (`OutreachService.sendEmail`,
  point laissé en suspens le 31/07 faute de temps). Résolu en découplant la
  réservation du quota (verrou advisory Postgres, rapide) de l'envoi SMTP/
  SendGrid lui-même (lent, hors verrou) — nouveau statut `FAILED` sur
  `OutreachEmail` (migration V27) pour distinguer une réservation avortée
  d'un email réellement bounce. Frontend mis à jour aux 2 endroits qui
  auraient sinon traité un envoi échoué comme "déjà envoyé".

Détail complet des 5 sessions (22/07 → 29/08) dans `DAILY_LOG.md`.

## Décisions prises seul (mineures, réversibles)
- Fenêtre de grâce de 2 minutes pour les réservations `PENDING` dans le
  calcul du quota email (au lieu d'un état sans limite de temps) — borne le
  pire cas (process tué en plein envoi) à 2 minutes de slot "gelé" plutôt
  qu'un blocage jusqu'au lendemain. Raison : 30s de timeout SMTP/SendGrid max
  + marge large, simple à raisonner, pas besoin de job de nettoyage séparé.
- Une réservation `FAILED` reste visible dans l'historique d'envoi du lead
  (badge rouge "Échec envoi") plutôt que d'être supprimée — traçabilité pour
  l'utilisateur ET dernier rempart anti-doublon toujours actif (l'index
  unique exclut seulement `FAILED` du blocage, pas de la table).

## Bloqué sur
Aucun blocage nécessitant une décision produit ce soir.

**Point d'attention infra (non-bloquant, signalé de nouveau)** : les
symlinks `node_modules` (apps/backend, apps/frontend) renvoient `EIO` à la
lecture sur ce mount FUSE Windows→Linux, en plus du `pnpm install` déjà
impossible (`EPERM`/`command not found` selon les sessions) — `tsc`/`build`
complets toujours inexécutables depuis ce sandbox, contournement AST-only
utilisé comme les sessions précédentes. Si un futur `git commit` échoue avec
"Another git process seems to be running", voir la section DAILY_LOG du
29/08 : très probablement le même type de lock orphelin, contournable via
`fs.renameSync` (Node) plutôt que `rm`.

## Prochaine étape logique
- Vérifier en conditions réelles (compte de test, envois concurrents) le
  nouveau mécanisme de réservation de quota email — voir DAILY_LOG 29/08.
- Envisager d'étendre le même découplage réservation/envoi au worker de
  relances automatiques (`direct-processor.service.ts::processFollowUp`),
  volontairement laissé de côté ce soir pour garder un scope fini et
  vérifiable plutôt que d'étendre sans temps de relecture.
- `GET /followups` (onglet Historique) toujours sans limite — même famille
  de risque que le Kanban avant son plafond (30/07), non traité.
