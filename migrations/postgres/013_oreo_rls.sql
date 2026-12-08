-- PostgreSQL-only, run manually after 013 with approved migration credentials.
-- Does not create or grant a superuser/runtime role. Use a non-owner, non-BYPASSRLS role.
BEGIN;
SET LOCAL search_path TO riskrule_crm, pg_catalog;
ALTER TABLE companion_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE companion_preferences FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oreo_self ON companion_preferences;
CREATE POLICY oreo_self ON companion_preferences USING (user_id = NULLIF(current_setting('app.current_user_id',true),'')) WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id',true),''));
ALTER TABLE companion_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE companion_conversations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oreo_self ON companion_conversations;
CREATE POLICY oreo_self ON companion_conversations USING (user_id = NULLIF(current_setting('app.current_user_id',true),'')) WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id',true),''));
ALTER TABLE companion_tool_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE companion_tool_executions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oreo_self ON companion_tool_executions;
CREATE POLICY oreo_self ON companion_tool_executions USING (user_id = NULLIF(current_setting('app.current_user_id',true),'')) WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id',true),''));
ALTER TABLE companion_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE companion_reminders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oreo_self ON companion_reminders;
CREATE POLICY oreo_self ON companion_reminders USING (user_id = NULLIF(current_setting('app.current_user_id',true),'')) WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id',true),''));
ALTER TABLE assistant_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE assistant_messages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oreo_self ON assistant_messages;
CREATE POLICY oreo_self ON assistant_messages USING (user_id = NULLIF(current_setting('app.current_user_id',true),'')) WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id',true),''));
ALTER TABLE ai_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oreo_self ON ai_usage_logs;
CREATE POLICY oreo_self ON ai_usage_logs USING (user_id = NULLIF(current_setting('app.current_user_id',true),'')) WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id',true),''));
ALTER TABLE personal_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE personal_notes FORCE ROW LEVEL SECURITY;
ALTER TABLE personal_note_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE personal_note_revisions FORCE ROW LEVEL SECURITY;
ALTER TABLE confidential_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE confidential_complaints FORCE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS personal_notes_author_only ON personal_notes;
CREATE POLICY personal_notes_author_only ON personal_notes USING (author_id = NULLIF(current_setting('app.current_user_id',true),'')) WITH CHECK (author_id = NULLIF(current_setting('app.current_user_id',true),''));
DROP POLICY IF EXISTS personal_note_revs_author_only ON personal_note_revisions;
CREATE POLICY personal_note_revs_author_only ON personal_note_revisions USING (EXISTS (SELECT 1 FROM personal_notes n WHERE n.id=note_id AND n.author_id=NULLIF(current_setting('app.current_user_id',true),'')));
DROP POLICY IF EXISTS complaints_scoped_access ON confidential_complaints;
CREATE POLICY complaints_scoped_access ON confidential_complaints USING (
NULLIF(current_setting('app.current_user_id',true),'') IS NOT NULL AND
(author_id=current_setting('app.current_user_id',true)
OR (current_setting('app.current_user_role',true)='Owner' AND recipient_scope IN ('Owner & HR','Owner Only'))
OR (current_setting('app.current_user_role',true)='HR' AND recipient_scope IN ('Owner & HR','HR Only'))))
WITH CHECK (author_id=NULLIF(current_setting('app.current_user_id',true),'') OR current_setting('app.current_user_role',true) IN ('Owner','HR'));
DROP POLICY IF EXISTS notifications_owner_only ON notifications;
CREATE POLICY notifications_owner_only ON notifications USING (user_id=NULLIF(current_setting('app.current_user_id',true),'')) WITH CHECK (user_id=NULLIF(current_setting('app.current_user_id',true),''));
DROP POLICY IF EXISTS notifications_authorized_insert ON notifications;
CREATE POLICY notifications_authorized_insert ON notifications FOR INSERT WITH CHECK (NULLIF(current_setting('app.current_user_id',true),'') IS NOT NULL);
COMMIT;

