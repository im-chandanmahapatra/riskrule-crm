CREATE TABLE IF NOT EXISTS personal_notes(
 id text PRIMARY KEY,
 author_id text NOT NULL REFERENCES staff(id),
 title text NOT NULL,
 body text NOT NULL DEFAULT '',
 pinned integer NOT NULL DEFAULT 0,
 entity_type text NOT NULL DEFAULT '',
 entity_id text NOT NULL DEFAULT '',
 entity_label text NOT NULL DEFAULT '',
 deleted_at text NOT NULL DEFAULT '',
 created_at text NOT NULL,
 updated_at text NOT NULL);
CREATE INDEX IF NOT EXISTS personal_notes_author_idx ON personal_notes(author_id, deleted_at, updated_at);
CREATE TABLE IF NOT EXISTS personal_note_revisions(
 id text PRIMARY KEY,
 note_id text NOT NULL REFERENCES personal_notes(id) ON DELETE CASCADE,
 title text NOT NULL,
 body text NOT NULL DEFAULT '',
 entity_type text NOT NULL DEFAULT '',
 entity_id text NOT NULL DEFAULT '',
 entity_label text NOT NULL DEFAULT '',
 created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS personal_note_revs_idx ON personal_note_revisions(note_id, created_at);
CREATE TABLE IF NOT EXISTS confidential_complaints(
 id text PRIMARY KEY,
 author_id text NOT NULL REFERENCES staff(id),
 author_name text NOT NULL DEFAULT '',
 recipient_scope text NOT NULL DEFAULT 'Owner & HR' CHECK(recipient_scope IN ('Owner & HR','Owner Only','HR Only')),
 category text NOT NULL,
 subject text NOT NULL,
 details text NOT NULL,
 anonymous integer NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'Submitted' CHECK(status IN ('Submitted','Under Review','Action Taken','Closed')),
 reviewed_by text REFERENCES staff(id),
 resolution_note text NOT NULL DEFAULT '',
 created_at text NOT NULL,
 updated_at text NOT NULL);
CREATE INDEX IF NOT EXISTS complaints_scope_idx ON confidential_complaints(recipient_scope, status, created_at);
CREATE INDEX IF NOT EXISTS complaints_author_idx ON confidential_complaints(author_id, created_at);
CREATE TABLE IF NOT EXISTS notifications(
 id text PRIMARY KEY,
 user_id text NOT NULL REFERENCES staff(id),
 category text NOT NULL,
 title text NOT NULL,
 message text NOT NULL,
 entity_type text NOT NULL DEFAULT '',
 entity_id text NOT NULL DEFAULT '',
 priority text NOT NULL DEFAULT 'Normal',
 read_at text NOT NULL DEFAULT '',
 created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id, read_at, created_at);
