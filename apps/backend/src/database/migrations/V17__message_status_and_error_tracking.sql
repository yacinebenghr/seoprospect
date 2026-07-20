-- Surface the real failure reason instead of a generic message, and let a
-- message generation attempt be visibly PENDING/FAILED instead of silently
-- leaving no row behind when it fails.
ALTER TABLE audits ADD COLUMN IF NOT EXISTS last_error TEXT;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'DONE';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS last_error TEXT;
ALTER TABLE messages ALTER COLUMN subject DROP NOT NULL;
ALTER TABLE messages ALTER COLUMN first_message DROP NOT NULL;
ALTER TABLE messages ALTER COLUMN follow_up_1 DROP NOT NULL;
ALTER TABLE messages ALTER COLUMN follow_up_2 DROP NOT NULL;
ALTER TABLE messages ALTER COLUMN final_follow_up DROP NOT NULL;
