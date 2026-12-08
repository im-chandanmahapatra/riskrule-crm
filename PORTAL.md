# `www.riskrule.in` Website Enquiry & Plan Sync Integration

The RiskRule CRM server connects to the `www.riskrule.in` integration endpoint (Supabase PostgREST / Data API) when `PORTAL_ENABLED=true`. Confirm the source table and public plan mapping before setting these environment variables in your server secret store.

```dotenv
PORTAL_ENABLED=true
PORTAL_URL=https://YOUR-PROJECT.supabase.co
PORTAL_API_KEY=
PORTAL_ACCESS_TOKEN=
PORTAL_ENQUIRIES_TABLE=enquiries
PORTAL_ENQUIRY_COLUMNS='{"sourceId":"id","name":"full_name","phone":"phone","email":"email","interest":"trader_profile","message":"message"}'
PORTAL_LISTINGS_TABLE=published_plans
PORTAL_LISTING_COLUMNS='{"plotId":"external_id","version":"crm_version","price":"price","status":"availability"}'
```

## Field mapping for `www.riskrule.in`

- **Inbound enquiries (`PORTAL_ENQUIRIES_TABLE`):** Map website signups, `/pricing` or `/prop-traders` contact forms, public chatbot handoffs, and `/r/:code` referral leads. `sourceId`, `name`, and at least one contact channel (`phone` or `email`) are required. Map trader segment / broker context (e.g., `"NIFTY Options · Dhan"` or `"Prop Desk · /r/alpha"`) to `interest`.
- **Outbound plan catalog (`PORTAL_LISTINGS_TABLE`):** Map each RiskRule plan's `externalId` (set in **Plans & Tiers → Edit plan**) to the public pricing table's unique identifier. Only approved INR price and availability status are synced when an authorized user clicks **Publish**.

## Reconciliation & retries

Enquiry reconciliation scans source rows by their stable keys in ordered pages, deduplicating by `source_id` so replays are safe. Plan publications update the remote row only when its `crm_version` is older than the approved CRM version. Transient network, rate-limit, and 5xx failures retry up to three times per sync cycle.
