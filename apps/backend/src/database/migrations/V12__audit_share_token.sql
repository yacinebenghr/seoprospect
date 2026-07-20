-- GAP-09: Add share_token column for public shareable audit reports
ALTER TABLE audits
  ADD COLUMN IF NOT EXISTS share_token VARCHAR UNIQUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_audits_share_token
  ON audits (share_token)
  WHERE share_token IS NOT NULL;
