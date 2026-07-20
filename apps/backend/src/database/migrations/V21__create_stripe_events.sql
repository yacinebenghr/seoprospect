-- Idempotence webhook Stripe : Stripe ré-émet un événement tant qu'il n'a pas
-- reçu de 200 (retries jusqu'à 3 jours). Sans registre des événements déjà
-- traités, un retry ré-appliquerait le plan/quotas (inoffensif) mais surtout
-- pourrait écraser un changement plus récent (ex: retry d'un ancien
-- subscription.updated après un subscription.deleted → l'utilisateur annulé
-- serait re-passé en plan payant).
--
-- La clé primaire est l'ID d'événement Stripe (evt_...). INSERT ... ON CONFLICT
-- DO NOTHING sert de verrou : seul le premier traitement passe.

CREATE TABLE stripe_events (
  id VARCHAR(255) PRIMARY KEY,
  type VARCHAR(100) NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Purge éventuelle des vieux événements (Stripe ne retry jamais au-delà de
-- 3 jours) — index pour un DELETE périodique efficace.
CREATE INDEX idx_stripe_events_processed_at ON stripe_events (processed_at);
