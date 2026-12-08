-- Defense-in-depth PostgreSQL Row-Level Security for Supabase (riskrule_crm schema).
-- Run once on Supabase PostgreSQL after migrations 001-012 have been applied.
-- Node.js sets app.current_user_id and app.current_user_role inside each db.tx() via set_config(..., true).

SET search_path TO riskrule_crm, pg_catalog;

ALTER TABLE personal_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE personal_note_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE confidential_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS personal_notes_author_only ON personal_notes;
CREATE POLICY personal_notes_author_only ON personal_notes
  USING (
    current_setting('app.current_user_id', true) IS NULL
    OR current_setting('app.current_user_id', true) = ''
    OR author_id = current_setting('app.current_user_id', true)
  )
  WITH CHECK (
    current_setting('app.current_user_id', true) IS NULL
    OR current_setting('app.current_user_id', true) = ''
    OR author_id = current_setting('app.current_user_id', true)
  );

DROP POLICY IF EXISTS personal_note_revs_author_only ON personal_note_revisions;
CREATE POLICY personal_note_revs_author_only ON personal_note_revisions
  USING (
    current_setting('app.current_user_id', true) IS NULL
    OR current_setting('app.current_user_id', true) = ''
    OR EXISTS (
      SELECT 1 FROM personal_notes n
      WHERE n.id = personal_note_revisions.note_id
        AND n.author_id = current_setting('app.current_user_id', true)
    )
  );

DROP POLICY IF EXISTS complaints_scoped_access ON confidential_complaints;
CREATE POLICY complaints_scoped_access ON confidential_complaints
  USING (
    current_setting('app.current_user_id', true) IS NULL
    OR current_setting('app.current_user_id', true) = ''
    OR author_id = current_setting('app.current_user_id', true)
    OR (current_setting('app.current_user_role', true) = 'Owner' AND recipient_scope IN ('Owner & HR', 'Owner Only'))
    OR (current_setting('app.current_user_role', true) = 'HR' AND recipient_scope IN ('Owner & HR', 'HR Only'))
  );

DROP POLICY IF EXISTS notifications_owner_only ON notifications;
CREATE POLICY notifications_owner_only ON notifications
  USING (
    current_setting('app.current_user_id', true) IS NULL
    OR current_setting('app.current_user_id', true) = ''
    OR user_id = current_setting('app.current_user_id', true)
  );
