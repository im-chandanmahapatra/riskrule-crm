# Portal enquiry and listing integration

The server connects to the portal's Supabase Data API when `PORTAL_ENABLED=true`. Confirm the source table and public plot mapping before filling in these example settings in the server environment. Use the API key for the portal project and an access token for a dedicated integration identity. Keep credentials in the server's secret store. Refresh or rotate the identity token before expiry.

```dotenv
PORTAL_ENABLED=true
PORTAL_URL=https://YOUR-PROJECT.supabase.co
PORTAL_API_KEY=
PORTAL_ACCESS_TOKEN=
PORTAL_ENQUIRIES_TABLE=enquiries
PORTAL_ENQUIRY_COLUMNS='{"sourceId":"id","name":"full_name","phone":"phone","email":"email","interest":"plot_ref","message":"message"}'
PORTAL_LISTINGS_TABLE=published_plots
PORTAL_LISTING_COLUMNS='{"plotId":"external_id","version":"crm_version","price":"price","status":"availability"}'
```

The example column names are illustrative. Map the enquiry ID, name, and at least one contact channel. Interest and message are optional. The enquiry source ID must be an immutable unique integer, UUID, or alphanumeric key with optional underscores or hyphens. Map a unique identifier on the portal's public listing to the CRM plot. The listing version must be a non-null integer, initially zero. Align currency units and availability values between both applications.

Grant the integration identity read access to the selected enquiry columns and access to read the listing identifier, version, approved price and availability. Restrict its update grant to those three published listing fields. Apply the appropriate row-level security policies for its business. The `PORTAL_API_KEY` setting can use the project's publishable API key with the separate scoped identity token. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [PostgREST table operations](https://docs.postgrest.org/en/stable/references/api/tables_views.html)

## Reconciliation

Enquiry reconciliation scans source rows by their stable keys in ordered pages. The CRM's unique source reference makes replay safe. Failed records are counted and reported after other valid records are processed. Fix data or permissions and reconcile again. For launch data, expose a restricted intake view for the active enquiries or an approved cutover period.

An approved publication updates the existing mapped public record only when its current version is older. If the previous attempt succeeded but the response was lost, the adapter checks the public values and acknowledges that version. A missing mapping, mismatched same-version payload or denied request stays actionable for retry. A newer remote version supersedes an older queued update. The portal database should enforce uniqueness of its external listing ID.

The adapter retries network, rate limit and server failures up to three attempts in a single operation. Unfinished work remains the responsibility of the CRM's persisted enquiry source and approved publication records. Reconcile them again after an outage.
