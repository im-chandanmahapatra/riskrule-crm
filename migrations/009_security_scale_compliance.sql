CREATE TABLE IF NOT EXISTS auth_rate_limits(
 scope_key text PRIMARY KEY,
 attempts integer NOT NULL DEFAULT 0,
 window_start text NOT NULL,
 locked_until text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS password_resets(
 token_hash text PRIMARY KEY,
 user_id text NOT NULL REFERENCES staff(id),
 expires_at text NOT NULL,
 used_at text NOT NULL DEFAULT '');
ALTER TABLE staff ADD COLUMN totp_secret text NOT NULL DEFAULT '';
ALTER TABLE staff ADD COLUMN totp_enabled integer NOT NULL DEFAULT 0;
ALTER TABLE staff ADD COLUMN recovery_codes_hash text NOT NULL DEFAULT '[]';
ALTER TABLE sessions ADD COLUMN created_at text NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN last_seen_at text NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN user_agent text NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN ip_address text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS leads_stage_created ON leads(stage,created_at);
CREATE INDEX IF NOT EXISTS tickets_updated_idx ON support_tickets(updated_at);
CREATE INDEX IF NOT EXISTS audit_at_idx ON audit(at);
