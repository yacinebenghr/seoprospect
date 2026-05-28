CREATE TABLE inbound_emails (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  from_email VARCHAR(255) NOT NULL,
  to_email VARCHAR(255) NOT NULL,
  subject VARCHAR(500) NOT NULL,
  body_text TEXT,
  body_html TEXT,
  provider VARCHAR(100),
  raw_payload JSONB NOT NULL DEFAULT '{}',
  matched_lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
  matched_outreach_id UUID REFERENCES outreach_emails(id) ON DELETE SET NULL,
  processed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_inbound_emails_from_email ON inbound_emails(from_email);
CREATE INDEX idx_inbound_emails_matched_lead_id ON inbound_emails(matched_lead_id);
CREATE INDEX idx_inbound_emails_processed ON inbound_emails(processed) WHERE processed = false;
