ALTER TABLE staff ADD COLUMN availability text NOT NULL DEFAULT 'Available';
ALTER TABLE leads ADD COLUMN customer_code text;
CREATE UNIQUE INDEX IF NOT EXISTS leads_customer_code ON leads(customer_code) WHERE customer_code IS NOT NULL;
ALTER TABLE tasks ADD COLUMN priority text NOT NULL DEFAULT 'Medium';
ALTER TABLE tasks ADD COLUMN ticket_id text;
ALTER TABLE tasks ADD COLUMN lead_id text;
CREATE TABLE IF NOT EXISTS support_tickets(
 id text PRIMARY KEY,
 ticket_number integer NOT NULL UNIQUE,
 lead_id text REFERENCES leads(id),
 customer_name text NOT NULL,
 customer_email text NOT NULL DEFAULT '',
 customer_phone text NOT NULL DEFAULT '',
 customer_code text NOT NULL DEFAULT '',
 subject text NOT NULL,
 category text NOT NULL,
 description text NOT NULL,
 priority text NOT NULL DEFAULT 'Medium' CHECK(priority IN ('Low','Medium','High','Urgent')),
 status text NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','Assigned','In Progress','Waiting on Customer','Escalated','Resolved','Closed')),
 channel text NOT NULL DEFAULT 'In-App Support',
 broker text NOT NULL DEFAULT '',
 assignee_id text REFERENCES staff(id),
 created_by text REFERENCES staff(id),
 escalated_to text REFERENCES staff(id),
 escalation_reason text NOT NULL DEFAULT '',
 resolution_summary text NOT NULL DEFAULT '',
 sla_due_at text NOT NULL,
 first_response_at text,
 resolved_at text,
 closed_at text,
 version integer NOT NULL DEFAULT 1,
 created_at text NOT NULL,
 updated_at text NOT NULL);
CREATE INDEX IF NOT EXISTS tickets_status_priority ON support_tickets(status,priority,updated_at);
CREATE INDEX IF NOT EXISTS tickets_assignee ON support_tickets(assignee_id,status);
CREATE INDEX IF NOT EXISTS tickets_lead ON support_tickets(lead_id);
CREATE TABLE IF NOT EXISTS ticket_messages(
 id text PRIMARY KEY,
 ticket_id text NOT NULL REFERENCES support_tickets(id),
 author_id text REFERENCES staff(id),
 author_name text NOT NULL,
 author_role text NOT NULL DEFAULT 'Employee',
 kind text NOT NULL DEFAULT 'reply' CHECK(kind IN ('reply','customer','internal_note','system')),
 channel text NOT NULL DEFAULT 'In-App Support',
 body text NOT NULL,
 created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS ticket_messages_by_ticket ON ticket_messages(ticket_id,created_at);
CREATE TABLE IF NOT EXISTS conversations(
 id text PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('direct','group')),
 name text NOT NULL DEFAULT '',
 description text NOT NULL DEFAULT '',
 created_by text REFERENCES staff(id),
 created_at text NOT NULL,
 updated_at text NOT NULL);
CREATE TABLE IF NOT EXISTS conversation_members(
 conversation_id text NOT NULL REFERENCES conversations(id),
 user_id text NOT NULL REFERENCES staff(id),
 last_read_at text NOT NULL DEFAULT '',
 PRIMARY KEY(conversation_id,user_id));
CREATE INDEX IF NOT EXISTS conversation_members_by_user ON conversation_members(user_id);
CREATE TABLE IF NOT EXISTS team_messages(
 id text PRIMARY KEY,
 conversation_id text NOT NULL REFERENCES conversations(id),
 sender_id text NOT NULL REFERENCES staff(id),
 sender_name text NOT NULL,
 sender_role text NOT NULL,
 body text NOT NULL,
 created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS team_messages_by_conv ON team_messages(conversation_id,created_at);
CREATE TABLE IF NOT EXISTS announcements(
 id text PRIMARY KEY,
 title text NOT NULL,
 body text NOT NULL,
 priority text NOT NULL DEFAULT 'Normal' CHECK(priority IN ('Normal','Important','Urgent')),
 pinned integer NOT NULL DEFAULT 0,
 author_id text REFERENCES staff(id),
 author_name text NOT NULL,
 author_role text NOT NULL,
 created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS announcements_order ON announcements(pinned,created_at);
CREATE TABLE IF NOT EXISTS kb_articles(
 id text PRIMARY KEY,
 slug text NOT NULL UNIQUE,
 title text NOT NULL,
 category text NOT NULL,
 summary text NOT NULL,
 body text NOT NULL,
 reply_template text NOT NULL DEFAULT '',
 tags text NOT NULL DEFAULT '',
 helpful_count integer NOT NULL DEFAULT 0,
 updated_at text NOT NULL);
CREATE TABLE IF NOT EXISTS assistant_messages(
 id text PRIMARY KEY,
 user_id text NOT NULL REFERENCES staff(id),
 role text NOT NULL CHECK(role IN ('user','assistant')),
 body text NOT NULL,
 sources text NOT NULL DEFAULT '[]',
 ticket_id text,
 draft_reply text NOT NULL DEFAULT '',
 engine text NOT NULL DEFAULT 'kb',
 created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS assistant_by_user ON assistant_messages(user_id,created_at);
CREATE TABLE IF NOT EXISTS notification_reads(
 user_id text NOT NULL REFERENCES staff(id),
 notification_key text NOT NULL,
 read_at text NOT NULL,
 PRIMARY KEY(user_id,notification_key));
