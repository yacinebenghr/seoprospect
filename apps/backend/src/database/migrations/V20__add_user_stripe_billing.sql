-- GAP-06 : intégration Stripe — identifiants de facturation sur l'utilisateur.
-- stripe_customer_id : identifiant client Stripe (créé au premier checkout, réutilisé ensuite)
-- stripe_subscription_id : abonnement actif (mis à jour par le webhook)

ALTER TABLE users
  ADD COLUMN stripe_customer_id VARCHAR(255) NULL,
  ADD COLUMN stripe_subscription_id VARCHAR(255) NULL;

-- Un customer Stripe ne doit être rattaché qu'à un seul compte.
CREATE UNIQUE INDEX idx_users_stripe_customer_id
  ON users (stripe_customer_id)
  WHERE stripe_customer_id IS NOT NULL;

CREATE INDEX idx_users_stripe_subscription_id
  ON users (stripe_subscription_id)
  WHERE stripe_subscription_id IS NOT NULL;
