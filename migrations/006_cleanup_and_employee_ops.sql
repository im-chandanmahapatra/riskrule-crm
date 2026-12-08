ALTER TABLE support_tickets ADD COLUMN last_edited_by text;
ALTER TABLE support_tickets ADD COLUMN csat_score integer;
ALTER TABLE support_tickets ADD COLUMN csat_comment text NOT NULL DEFAULT '';
ALTER TABLE ticket_messages ADD COLUMN delivery_status text NOT NULL DEFAULT 'logged_local';
ALTER TABLE ticket_messages ADD COLUMN delivery_ref text NOT NULL DEFAULT '';
ALTER TABLE staff ADD COLUMN notification_prefs text NOT NULL DEFAULT '{}';
ALTER TABLE staff ADD COLUMN shift_name text NOT NULL DEFAULT 'Market Hours (09:00-17:30 IST)';
ALTER TABLE staff ADD COLUMN phone text NOT NULL DEFAULT '';
ALTER TABLE staff ADD COLUMN designation text NOT NULL DEFAULT '';
ALTER TABLE staff ADD COLUMN join_date text NOT NULL DEFAULT '';
ALTER TABLE staff ADD COLUMN employment_type text NOT NULL DEFAULT 'Full-time';
ALTER TABLE staff ADD COLUMN manager_id text;
ALTER TABLE staff ADD COLUMN birthday text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS webhook_events(
 id text PRIMARY KEY,
 source text NOT NULL,
 event_type text NOT NULL,
 status text NOT NULL DEFAULT 'processed',
 received_at text NOT NULL);
CREATE TABLE IF NOT EXISTS webhook_deliveries(
 id text PRIMARY KEY,
 source text NOT NULL,
 event_type text NOT NULL,
 payload text NOT NULL,
 status text NOT NULL DEFAULT 'received',
 http_status integer NOT NULL DEFAULT 200,
 error_message text NOT NULL DEFAULT '',
 retry_count integer NOT NULL DEFAULT 0,
 created_at text NOT NULL,
 updated_at text NOT NULL);
CREATE INDEX IF NOT EXISTS webhook_deliveries_status ON webhook_deliveries(status,created_at);
CREATE TABLE IF NOT EXISTS attachments(
 id text PRIMARY KEY,
 owner_kind text NOT NULL CHECK(owner_kind IN ('ticket','message','document','request')),
 owner_id text NOT NULL,
 filename text NOT NULL,
 mime_type text NOT NULL,
 size_bytes integer NOT NULL,
 storage_key text NOT NULL,
 uploaded_by text REFERENCES staff(id),
 uploader_name text NOT NULL,
 created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS attachments_by_owner ON attachments(owner_kind,owner_id,created_at);
CREATE TABLE IF NOT EXISTS employee_requests(
 id text PRIMARY KEY,
 employee_id text NOT NULL REFERENCES staff(id),
 employee_name text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('Leave','Shift Swap','Expense','IT & Access','HR Inquiry')),
 subject text NOT NULL,
 details text NOT NULL,
 start_date text NOT NULL DEFAULT '',
 end_date text NOT NULL DEFAULT '',
 days_count double precision NOT NULL DEFAULT 0,
 amount double precision NOT NULL DEFAULT 0,
 leave_type text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Approved','Rejected','Withdrawn')),
 reviewer_id text REFERENCES staff(id),
 reviewer_name text NOT NULL DEFAULT '',
 review_note text NOT NULL DEFAULT '',
 version integer NOT NULL DEFAULT 1,
 created_at text NOT NULL,
 updated_at text NOT NULL);
CREATE INDEX IF NOT EXISTS employee_requests_by_emp ON employee_requests(employee_id,status,created_at);
CREATE TABLE IF NOT EXISTS attendance_logs(
 id text PRIMARY KEY,
 user_id text NOT NULL REFERENCES staff(id),
 work_date text NOT NULL,
 shift_name text NOT NULL DEFAULT 'Market Hours (09:00-17:30 IST)',
 clock_in text NOT NULL,
 clock_out text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Present' CHECK(status IN ('Present','Late','Half Day','Remote','On Leave','Absent')),
 note text NOT NULL DEFAULT '',
 UNIQUE(user_id,work_date));
CREATE INDEX IF NOT EXISTS attendance_by_date ON attendance_logs(work_date,user_id);
