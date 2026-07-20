-- V19: Add optional custom SMTP configuration per user (Starter+ plan feature)
-- If smtp_host is NULL the system falls back to SendGrid.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS smtp_host VARCHAR(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS smtp_port INTEGER DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS smtp_user VARCHAR(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS smtp_pass VARCHAR(512) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS smtp_from VARCHAR(255) DEFAULT NULL;
