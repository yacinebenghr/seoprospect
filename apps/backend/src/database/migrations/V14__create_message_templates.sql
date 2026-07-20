-- GAP-10: Message templates — allow users to save edited messages as reusable templates.
CREATE TABLE message_templates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  tone VARCHAR(100),
  subject VARCHAR(500),
  first_message TEXT,
  follow_up_1 TEXT,
  follow_up_2 TEXT,
  final_follow_up TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_message_templates_user_id ON message_templates(user_id);
