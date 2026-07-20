CREATE TYPE audit_status AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE', 'FAILED');

CREATE TABLE audits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  workflow_run_id VARCHAR(255),
  seo_score INTEGER CHECK (seo_score >= 0 AND seo_score <= 100),
  issues JSONB NOT NULL DEFAULT '[]',
  quick_wins JSONB NOT NULL DEFAULT '[]',
  sales_angle TEXT,
  summary TEXT,
  raw_pagespeed_data JSONB,
  status audit_status NOT NULL DEFAULT 'PENDING',
  generated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audits_lead_id ON audits(lead_id);
CREATE INDEX idx_audits_status ON audits(status);
