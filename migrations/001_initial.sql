CREATE TABLE IF NOT EXISTS staff (
 id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, hash text NOT NULL,
 role text NOT NULL CHECK(role IN ('Owner','Manager','HR','Employee')), team text NOT NULL,
 grants text NOT NULL, active integer NOT NULL DEFAULT 1);
CREATE UNIQUE INDEX IF NOT EXISTS one_owner ON staff(role) WHERE role='Owner';
CREATE TABLE IF NOT EXISTS sessions(token text PRIMARY KEY, user_id text NOT NULL REFERENCES staff(id), expires text NOT NULL);
CREATE TABLE IF NOT EXISTS plots(id text PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL, price double precision NOT NULL CHECK(price>=0),
 status text NOT NULL DEFAULT 'Available', version integer NOT NULL DEFAULT 1, published_price double precision,
 published_status text, published_version integer, delivered_version integer, external_id text UNIQUE);
CREATE TABLE IF NOT EXISTS leads(id text PRIMARY KEY, name text NOT NULL, email text NOT NULL, phone text NOT NULL,
 source text NOT NULL, source_id text UNIQUE, private integer NOT NULL, assignee_id text REFERENCES staff(id),
 plot_id text REFERENCES plots(id), stage text NOT NULL, next_action text NOT NULL, due text NOT NULL, version integer NOT NULL DEFAULT 1,
 interest text NOT NULL DEFAULT '', message text NOT NULL DEFAULT '', created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS lead_inbox ON leads(assignee_id,private,due);
CREATE TABLE IF NOT EXISTS activities(id text PRIMARY KEY, lead_id text REFERENCES leads(id), actor_id text REFERENCES staff(id), type text NOT NULL, note text NOT NULL, at text NOT NULL);
CREATE TABLE IF NOT EXISTS reservations(id text PRIMARY KEY, lead_id text NOT NULL REFERENCES leads(id), plot_id text NOT NULL REFERENCES plots(id),
 requester text NOT NULL REFERENCES staff(id), approver text REFERENCES staff(id), status text NOT NULL, review_date text NOT NULL DEFAULT '', created_at text NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS held_plot ON reservations(plot_id) WHERE status IN ('Pending','Approved');
CREATE UNIQUE INDEX IF NOT EXISTS held_lead ON reservations(lead_id) WHERE status IN ('Pending','Approved');
CREATE INDEX IF NOT EXISTS activity_by_lead ON activities(lead_id,at);
CREATE TABLE IF NOT EXISTS assignments(
 id text PRIMARY KEY, lead_id text NOT NULL REFERENCES leads(id), actor_id text NOT NULL REFERENCES staff(id),
 recipient_id text REFERENCES staff(id), actor_name text NOT NULL, previous_name text NOT NULL,
 recipient_name text NOT NULL, at text NOT NULL);
CREATE INDEX IF NOT EXISTS assignment_by_lead ON assignments(lead_id,at);
CREATE INDEX IF NOT EXISTS reservation_by_lead ON reservations(lead_id,created_at);
CREATE TABLE IF NOT EXISTS audit(id text PRIMARY KEY, action text NOT NULL, actor text NOT NULL, previous text NOT NULL, recipient text NOT NULL, subject text NOT NULL, at text NOT NULL);
CREATE TABLE IF NOT EXISTS properties(
 id text PRIMARY KEY, name text NOT NULL, address text NOT NULL, team text NOT NULL, version integer NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS leases(
 id text PRIMARY KEY, property_id text NOT NULL REFERENCES properties(id), tenant text NOT NULL, contact text NOT NULL,
 start_date text NOT NULL, end_date text NOT NULL, rent integer NOT NULL CHECK(rent>0), version integer NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS lease_dates ON leases(property_id,start_date,end_date);
CREATE TABLE IF NOT EXISTS payments(
 id text PRIMARY KEY, lease_id text NOT NULL REFERENCES leases(id), period text NOT NULL, paid_on text NOT NULL,
 amount integer NOT NULL CHECK(amount>0), reference text NOT NULL, request_id text NOT NULL UNIQUE,
 actor_id text NOT NULL REFERENCES staff(id), created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS payments_by_lease ON payments(lease_id,period);
CREATE TABLE IF NOT EXISTS tasks(
 id text PRIMARY KEY, title text NOT NULL, description text NOT NULL, due text NOT NULL,
 assignee_id text NOT NULL REFERENCES staff(id), creator_id text NOT NULL REFERENCES staff(id),
 property_id text REFERENCES properties(id), status text NOT NULL DEFAULT 'Open', version integer NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS tasks_by_person ON tasks(assignee_id,due);
CREATE TABLE IF NOT EXISTS targets(
 id text PRIMARY KEY, assignee_id text NOT NULL REFERENCES staff(id), month text NOT NULL,
 metric text NOT NULL, goal integer NOT NULL, version integer NOT NULL DEFAULT 1, UNIQUE(assignee_id,month,metric));
CREATE INDEX IF NOT EXISTS activity_by_actor ON activities(actor_id,at);
CREATE TABLE IF NOT EXISTS whatsapp_messages(id text PRIMARY KEY,sender text NOT NULL,lead_id text NOT NULL REFERENCES leads(id),received_at text NOT NULL);
CREATE INDEX IF NOT EXISTS whatsapp_by_sender ON whatsapp_messages(sender,received_at);
CREATE TABLE IF NOT EXISTS sales(
 reservation_id text PRIMARY KEY REFERENCES reservations(id),lead_id text NOT NULL REFERENCES leads(id),
 credited_to text NOT NULL REFERENCES staff(id), confirmed_by text NOT NULL REFERENCES staff(id),
 amount double precision NOT NULL CHECK(amount>=0), sold_on text NOT NULL);
CREATE INDEX IF NOT EXISTS sales_by_person ON sales(credited_to,sold_on);
CREATE TABLE IF NOT EXISTS receipt_reversals(payment_id text PRIMARY KEY REFERENCES payments(id),
 reason text NOT NULL, actor_id text NOT NULL REFERENCES staff(id), at text NOT NULL);
