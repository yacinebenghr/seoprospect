-- V16: Lead tags
-- Allows users to attach colored labels to leads for custom segmentation.

CREATE TABLE IF NOT EXISTS lead_tags (
  id          UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id     UUID        NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(64) NOT NULL,
  color       VARCHAR(32) NOT NULL DEFAULT 'gray',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lead_tags_lead_id  ON lead_tags(lead_id);
CREATE INDEX idx_lead_tags_user_id  ON lead_tags(user_id);

-- Prevent duplicate tag names on the same lead for the same user
CREATE UNIQUE INDEX idx_lead_tags_unique ON lead_tags(lead_id, user_id, LOWER(name));
