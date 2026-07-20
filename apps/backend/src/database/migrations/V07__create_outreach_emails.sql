CREATE TYPE delivery_status AS ENUM ('PENDING', 'SENT', 'BOUNCED', 'OPENED', 'REPLIED');
CREATE TYPE follow_up_type AS ENUM ('FOLLOWUP_1', 'FOLLOWUP_2', 'FINAL');

CREATE TABLE outreach_emails (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  type follow_up_type,
  subject VARCHAR(500) NOT NULL,
  body TEXT NOT NULL,
  sent_at TIMESTAMPTZ,
  delivery_status delivery_status NOT NULL DEFAULT 'PENDING',
  provider_message_id VARCHAR(255),
  provider VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_outreach_emails_lead_id ON outreach_emails(lead_id);
CREATE INDEX idx_outreach_emails_delivery_status ON outreach_emails(delivery_status);
