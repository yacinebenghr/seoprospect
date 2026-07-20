CREATE TYPE workflow_type AS ENUM ('AUDIT', 'MESSAGE', 'FOLLOWUP', 'SEND');
CREATE TYPE queue_status AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'FAILED', 'DEAD');

CREATE TABLE workflow_queue (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workflow_type workflow_type NOT NULL,
  lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  status queue_status NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_attempt_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workflow_queue_status ON workflow_queue(status);
CREATE INDEX idx_workflow_queue_next_attempt ON workflow_queue(next_attempt_at) WHERE status = 'PENDING';
CREATE INDEX idx_workflow_queue_lead_id ON workflow_queue(lead_id);

CREATE TRIGGER workflow_queue_updated_at
  BEFORE UPDATE ON workflow_queue
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
