CREATE TABLE IF NOT EXISTS company_transactions(
 id text PRIMARY KEY,
 external_ref text NOT NULL UNIQUE,
 source text NOT NULL DEFAULT 'riskrule.in',
 kind text NOT NULL DEFAULT 'b2c_payment',
 customer_id text REFERENCES customers(id),
 lead_id text REFERENCES leads(id),
 riskrule_user_id text NOT NULL DEFAULT '',
 organization_id text NOT NULL DEFAULT '',
 plan_code text NOT NULL DEFAULT '',
 billing_cycle text NOT NULL DEFAULT '',
 amount_inr double precision NOT NULL CHECK(amount_inr>=0),
 currency text NOT NULL DEFAULT 'INR',
 referral_code text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'captured',
 paid_on text NOT NULL,
 created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS company_tx_paid_idx ON company_transactions(paid_on, kind);
CREATE INDEX IF NOT EXISTS company_tx_ref_idx ON company_transactions(referral_code, status);
CREATE TABLE IF NOT EXISTS company_sync_state(
 id text PRIMARY KEY,
 last_sync_at text NOT NULL DEFAULT '',
 last_status text NOT NULL DEFAULT 'idle',
 last_error text NOT NULL DEFAULT '',
 users_synced integer NOT NULL DEFAULT 0,
 orgs_synced integer NOT NULL DEFAULT 0,
 payments_synced integer NOT NULL DEFAULT 0,
 tickets_created integer NOT NULL DEFAULT 0,
 updated_at text NOT NULL);
CREATE TABLE IF NOT EXISTS company_org_snapshots(
 id text PRIMARY KEY,
 name text NOT NULL,
 org_code text NOT NULL,
 status text NOT NULL,
 plan_type text NOT NULL,
 owner_email text NOT NULL DEFAULT '',
 owner_name text NOT NULL DEFAULT '',
 active_students integer NOT NULL DEFAULT 0,
 seat_limit integer NOT NULL DEFAULT 5,
 active_staff integer NOT NULL DEFAULT 0,
 staff_limit integer NOT NULL DEFAULT 2,
 storage_used_bytes text NOT NULL DEFAULT '0',
 storage_limit_bytes text NOT NULL DEFAULT '0',
 ai_credits_used integer NOT NULL DEFAULT 0,
 ai_credits_limit integer NOT NULL DEFAULT 0,
 total_revenue_inr double precision NOT NULL DEFAULT 0,
 trial_ends_at text NOT NULL DEFAULT '',
 created_at text NOT NULL DEFAULT '',
 synced_at text NOT NULL);
CREATE TABLE IF NOT EXISTS company_user_snapshots(
 id text PRIMARY KEY,
 email text NOT NULL,
 full_name text NOT NULL DEFAULT '',
 phone_number text NOT NULL DEFAULT '',
 role text NOT NULL DEFAULT 'USER',
 plan text NOT NULL DEFAULT 'FREE',
 total_trades integer NOT NULL DEFAULT 0,
 net_pnl double precision NOT NULL DEFAULT 0,
 referral_code text NOT NULL DEFAULT '',
 broker_names text NOT NULL DEFAULT '',
 created_at text NOT NULL DEFAULT '',
 synced_at text NOT NULL);
ALTER TABLE affiliates ADD COLUMN source text NOT NULL DEFAULT 'crm';
ALTER TABLE affiliates ADD COLUMN riskrule_user_id text;
CREATE UNIQUE INDEX IF NOT EXISTS affiliates_rr_user_uniq ON affiliates(riskrule_user_id) WHERE riskrule_user_id IS NOT NULL;
ALTER TABLE affiliate_payouts ADD COLUMN external_id text;
CREATE UNIQUE INDEX IF NOT EXISTS aff_payouts_ext_uniq ON affiliate_payouts(external_id) WHERE external_id IS NOT NULL;
ALTER TABLE support_tickets ADD COLUMN external_event_id text;
CREATE UNIQUE INDEX IF NOT EXISTS tickets_ext_event_uniq ON support_tickets(external_event_id) WHERE external_event_id IS NOT NULL;
