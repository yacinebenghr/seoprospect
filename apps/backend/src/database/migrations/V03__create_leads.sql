CREATE TYPE lead_source AS ENUM ('MANUAL', 'CSV_IMPORT', 'EXTENSION', 'API');
CREATE TYPE pipeline_status AS ENUM (
  'NEW', 'AUDIT_READY', 'MESSAGE_READY', 'SENT',
  'FOLLOWUP_1', 'FOLLOWUP_2', 'REPLIED', 'CALL_BOOKED',
  'PROPOSAL_SENT', 'WON', 'LOST'
);

CREATE TABLE leads (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_name VARCHAR(255) NOT NULL,
  website VARCHAR(500) NOT NULL,
  niche VARCHAR(255),
  city VARCHAR(255),
  country VARCHAR(255),
  contact_name VARCHAR(255),
  contact_email VARCHAR(255),
  linkedin_url VARCHAR(500),
  phone VARCHAR(50),
  notes TEXT,
  source lead_source NOT NULL DEFAULT 'MANUAL',
  lead_score INTEGER NOT NULL DEFAULT 0 CHECK (lead_score >= 0 AND lead_score <= 100),
  pipeline_status pipeline_status NOT NULL DEFAULT 'NEW',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_leads_user_id ON leads(user_id);
CREATE INDEX idx_leads_pipeline_status ON leads(pipeline_status);
CREATE INDEX idx_leads_contact_email ON leads(contact_email);
CREATE INDEX idx_leads_company_name ON leads(company_name);

CREATE TRIGGER leads_updated_at
  BEFORE UPDATE ON leads
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
