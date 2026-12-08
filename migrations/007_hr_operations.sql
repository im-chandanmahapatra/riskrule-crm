CREATE TABLE IF NOT EXISTS leave_balances(
 id text PRIMARY KEY,
 user_id text NOT NULL REFERENCES staff(id),
 leave_type text NOT NULL,
 allocated double precision NOT NULL DEFAULT 12,
 used double precision NOT NULL DEFAULT 0,
 year integer NOT NULL,
 UNIQUE(user_id,leave_type,year));
CREATE TABLE IF NOT EXISTS onboarding_items(
 id text PRIMARY KEY,
 employee_id text NOT NULL REFERENCES staff(id),
 flow text NOT NULL DEFAULT 'Onboarding' CHECK(flow IN ('Onboarding','Offboarding')),
 title text NOT NULL,
 category text NOT NULL DEFAULT 'General',
 due_date text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','In Progress','Completed')),
 assignee_name text NOT NULL DEFAULT '',
 created_at text NOT NULL,
 updated_at text NOT NULL);
CREATE INDEX IF NOT EXISTS onboarding_by_emp ON onboarding_items(employee_id,flow,status);
CREATE TABLE IF NOT EXISTS employee_documents(
 id text PRIMARY KEY,
 employee_id text REFERENCES staff(id),
 title text NOT NULL,
 category text NOT NULL DEFAULT 'Policy',
 attachment_id text REFERENCES attachments(id),
 acknowledged integer NOT NULL DEFAULT 0,
 acknowledged_at text NOT NULL DEFAULT '',
 uploaded_by text REFERENCES staff(id),
 uploader_name text NOT NULL,
 created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS documents_by_emp ON employee_documents(employee_id,created_at);
CREATE TABLE IF NOT EXISTS recognitions(
 id text PRIMARY KEY,
 recipient_id text NOT NULL REFERENCES staff(id),
 recipient_name text NOT NULL,
 sender_id text NOT NULL REFERENCES staff(id),
 sender_name text NOT NULL,
 badge_label text NOT NULL,
 message text NOT NULL,
 created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS recognitions_by_time ON recognitions(created_at);
