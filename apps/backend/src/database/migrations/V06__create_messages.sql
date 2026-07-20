CREATE TYPE tone_type AS ENUM ('PROFESSIONAL', 'CASUAL', 'DIRECT', 'CONSULTATIVE');

CREATE TABLE messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  audit_id UUID REFERENCES audits(id) ON DELETE SET NULL,
  workflow_run_id VARCHAR(255),
  tone tone_type NOT NULL DEFAULT 'PROFESSIONAL',
  subject VARCHAR(500) NOT NULL,
  first_message TEXT NOT NULL,
  follow_up_1 TEXT NOT NULL,
  follow_up_2 TEXT NOT NULL,
  final_follow_up TEXT NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_messages_lead_id ON messages(lead_id);
