CREATE TYPE triggered_by AS ENUM ('USER', 'SYSTEM', 'WORKFLOW');

CREATE TABLE pipeline_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  from_status pipeline_status,
  to_status pipeline_status NOT NULL,
  triggered_by triggered_by NOT NULL DEFAULT 'USER',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pipeline_events_lead_id ON pipeline_events(lead_id);
CREATE INDEX idx_pipeline_events_created_at ON pipeline_events(created_at);
