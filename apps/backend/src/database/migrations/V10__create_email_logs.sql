CREATE TABLE email_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  outreach_email_id UUID NOT NULL REFERENCES outreach_emails(id) ON DELETE CASCADE,
  event VARCHAR(100) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_email_logs_outreach_email_id ON email_logs(outreach_email_id);
CREATE INDEX idx_email_logs_event ON email_logs(event);
