CREATE TABLE IF NOT EXISTS customers(
 id text PRIMARY KEY,
 customer_code text NOT NULL UNIQUE,
 riskrule_user_id text UNIQUE,
 name text NOT NULL,
 email text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',
 phone_e164 text NOT NULL DEFAULT '',
 broker text NOT NULL DEFAULT '',
 merged_into_id text REFERENCES customers(id),
 version integer NOT NULL DEFAULT 1,
 created_at text NOT NULL,
 updated_at text NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS customers_email_active_uniq ON customers(email) WHERE email <> '' AND merged_into_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS customers_phone_active_uniq ON customers(phone_e164) WHERE phone_e164 <> '' AND merged_into_id IS NULL;
CREATE INDEX IF NOT EXISTS customers_name_idx ON customers(name);
CREATE TABLE IF NOT EXISTS customer_merges(
 id text PRIMARY KEY,
 source_customer_id text NOT NULL,
 target_customer_id text NOT NULL,
 merged_by text NOT NULL,
 reason text NOT NULL DEFAULT '',
 snapshot_json text NOT NULL DEFAULT '{}',
 merged_at text NOT NULL);
CREATE INDEX IF NOT EXISTS customer_merges_target_idx ON customer_merges(target_customer_id, merged_at);
ALTER TABLE leads ADD COLUMN customer_id text REFERENCES customers(id);
ALTER TABLE leads ADD COLUMN lead_code text;
CREATE UNIQUE INDEX IF NOT EXISTS leads_lead_code_uniq ON leads(lead_code) WHERE lead_code IS NOT NULL;
ALTER TABLE support_tickets ADD COLUMN customer_id text REFERENCES customers(id);
CREATE INDEX IF NOT EXISTS tickets_customer_idx ON support_tickets(customer_id, updated_at);
ALTER TABLE staff ADD COLUMN employee_code text;
CREATE UNIQUE INDEX IF NOT EXISTS staff_employee_code_uniq ON staff(employee_code) WHERE employee_code IS NOT NULL;
