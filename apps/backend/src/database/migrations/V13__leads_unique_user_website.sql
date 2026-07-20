-- GAP-15: Prevent duplicate leads (same website) for the same user.
-- Renumbered from V11 to V13 to resolve version conflict with V11__create_inbound_emails.sql.
-- Uses a partial unique index (http/https variance handled at application level).
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_user_website
  ON leads (user_id, lower(regexp_replace(website, '^https?://', '')));
