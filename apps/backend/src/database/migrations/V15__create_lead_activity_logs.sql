-- V15: Lead activity logs (timestamped notes, calls, meetings per lead)
CREATE TABLE IF NOT EXISTS lead_activity_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(32) NOT NULL DEFAULT 'NOTE',
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lead_activity_lead_id ON lead_activity_logs(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_activity_user_id ON lead_activity_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_lead_activity_created_at ON lead_activity_logs(created_at DESC);
