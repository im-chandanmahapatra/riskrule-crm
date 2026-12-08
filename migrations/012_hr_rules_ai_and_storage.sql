CREATE TABLE IF NOT EXISTS lead_assignment_rules(
 id text PRIMARY KEY,
 enabled integer NOT NULL DEFAULT 0,
 mode text NOT NULL DEFAULT 'balanced' CHECK(mode IN ('balanced','round_robin')),
 respect_availability integer NOT NULL DEFAULT 1,
 prefer_customer_continuity integer NOT NULL DEFAULT 1,
 max_active_per_employee integer NOT NULL DEFAULT 15 CHECK(max_active_per_employee >= 1 AND max_active_per_employee <= 200),
 updated_by text NOT NULL DEFAULT '',
 updated_at text NOT NULL);
INSERT INTO lead_assignment_rules(id, enabled, mode, respect_availability, prefer_customer_continuity, max_active_per_employee, updated_by, updated_at) VALUES('default', 0, 'balanced', 1, 1, 15, 'system', '2026-01-01T00:00:00.000Z') ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS ai_usage_logs(
 id text PRIMARY KEY,
 user_id text NOT NULL REFERENCES staff(id),
 day text NOT NULL,
 requests integer NOT NULL DEFAULT 0,
 input_tokens integer NOT NULL DEFAULT 0,
 output_tokens integer NOT NULL DEFAULT 0,
 updated_at text NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS ai_usage_user_day_uniq ON ai_usage_logs(user_id, day);
ALTER TABLE attachments ADD COLUMN storage_provider text NOT NULL DEFAULT 'local';
