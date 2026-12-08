ALTER TABLE leads ADD COLUMN trader_segment text NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN primary_broker text NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN broker_connected integer NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN last_sync_at text NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN referral_code text NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN riskrule_user_id text;
ALTER TABLE leads ADD COLUMN plan_status text NOT NULL DEFAULT 'Free';
ALTER TABLE leads ADD COLUMN plan_expires_at text NOT NULL DEFAULT '';
ALTER TABLE leads ADD COLUMN archived_at text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS leads_riskrule_user ON leads(riskrule_user_id) WHERE riskrule_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS leads_referral_code ON leads(referral_code);
CREATE INDEX IF NOT EXISTS leads_plan_expiry ON leads(plan_expires_at);
ALTER TABLE sales ADD COLUMN razorpay_order_id text;
ALTER TABLE sales ADD COLUMN razorpay_payment_id text;
CREATE UNIQUE INDEX IF NOT EXISTS sales_razorpay_payment ON sales(razorpay_payment_id) WHERE razorpay_payment_id IS NOT NULL;
ALTER TABLE payments ADD COLUMN razorpay_order_id text;
ALTER TABLE payments ADD COLUMN razorpay_payment_id text;
CREATE TABLE IF NOT EXISTS affiliates(
 id text PRIMARY KEY,
 code text NOT NULL UNIQUE,
 partner_name text NOT NULL,
 email text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',
 commission_pct double precision NOT NULL DEFAULT 20,
 upi_or_bank text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Paused')),
 created_at text NOT NULL);
CREATE TABLE IF NOT EXISTS affiliate_payouts(
 id text PRIMARY KEY,
 affiliate_id text NOT NULL REFERENCES affiliates(id),
 period text NOT NULL,
 amount_paise integer NOT NULL CHECK(amount_paise>0),
 reference text NOT NULL,
 status text NOT NULL DEFAULT 'Paid' CHECK(status IN ('Pending','Paid')),
 paid_on text NOT NULL,
 actor_id text REFERENCES staff(id),
 created_at text NOT NULL);
CREATE TABLE IF NOT EXISTS workspace_settings(
 key text PRIMARY KEY,
 value text NOT NULL,
 updated_by text,
 updated_at text NOT NULL);
