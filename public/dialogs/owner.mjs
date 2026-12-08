import { safe as h, dayKey } from "../lib/ui-model.mjs";
import { saved, showDialog } from "../core/dialog.mjs";
import { data } from "../core/state.mjs";
import { article, lead } from "../core/state-selectors.mjs";
import { ticketCategories } from "../lib/constants.mjs";
import { inputField, selectField, textField } from "../lib/html.mjs";

const fields = (...items) => '<div class="form-grid">' + items.join("") + "</div>";

export function kbArticleDialog(id = "") {
  const existing = id ? article(id) : null;
  showDialog(
    existing ? "Edit KB article" : "New Knowledge Base article",
    fields(
      inputField("Article title", "title", existing?.title || "", "text", 'required maxlength="180"'),
      selectField(
        "Category",
        "category",
        ticketCategories.map((c) => [c, c]),
        existing?.category || "Broker Synchronization",
      ),
      inputField("Short summary", "summary", existing?.summary || "", "text", 'required maxlength="250"'),
      inputField("Search tags (comma-separated)", "tags", existing?.tags || "", "text", 'maxlength="400"'),
      textField("Playbook steps & guidance", "body", existing?.body || "", true),
      textField("Customer reply template (optional, supports {{customer}} & {{ticket}})", "replyTemplate", existing?.replyTemplate || "", false),
    ),
    (f) =>
      saved(
        "saveKbArticle",
        { ...f, id: existing?.id || "" },
        existing ? "KB article updated." : "KB article published.",
      ),
    existing ? "Update article" : "Publish article",
  );
}

export function saveAffiliateDialog(id = "") {
  const aff = (data.affiliates || []).find((a) => a.id === id);
  showDialog(
    aff ? `Edit affiliate · /r/${aff.code}` : "Add affiliate partner",
    fields(
      inputField("Partner name", "partnerName", aff?.partnerName || "", "text", 'required maxlength="150"'),
      inputField("Referral code (e.g. TRADERPRO)", "code", aff?.code || "", "text", 'required maxlength="40"'),
      inputField("Email", "email", aff?.email || "", "email"),
      inputField("Phone", "phone", aff?.phone || "", "tel", 'maxlength="60"'),
      inputField("Commission (%)", "commissionPct", String(aff?.commissionPct ?? 20), "number", 'required min="0" max="80" step="1"'),
      inputField("UPI ID / Bank account", "upiOrBank", aff?.upiOrBank || "", "text", 'maxlength="180"'),
      selectField("Status", "status", [["Active", "Active"], ["Paused", "Paused"]], aff?.status || "Active"),
    ),
    (f) => saved("saveAffiliate", { ...f, id: aff?.id || "" }, "Affiliate partner saved."),
    "Save partner",
  );
}

export function recordPayoutDialog(affiliateId) {
  const aff = (data.affiliates || []).find((a) => a.id === affiliateId);
  if (!aff) return;
  showDialog(
    `Record payout · ${aff.partnerName}`,
    `<p class="subtitle">/r/${h(aff.code)} · Pending: ₹${h(aff.pendingPayoutInr)}</p>` +
      fields(
        inputField("Amount (₹)", "amountInr", String(aff.pendingPayoutInr || ""), "number", 'required min="1" step="1"'),
        inputField("Period (YYYY-MM)", "period", dayKey().slice(0, 7), "month", "required"),
        inputField("Paid on", "paidOn", dayKey(), "date", "required"),
        inputField("UTR / Razorpay Payout Reference", "reference", "", "text", 'required maxlength="120"'),
      ),
    (f) =>
      saved(
        "recordAffiliatePayout",
        { ...f, affiliateId: aff.id },
        "Affiliate payout recorded.",
      ),
    "Record payout",
  );
}

export function mergeLeadDialog(key) {
  const [primaryId, duplicateId] = String(key || "").split("|");
  const primary = lead(primaryId);
  const dup = lead(duplicateId);
  if (!primary || !dup) return;
  showDialog(
    "Merge duplicate trader",
    `<p>Keep <strong>${h(primary.name)}</strong> (${h(primary.stage)}) and merge <strong>${h(dup.name)}</strong> (${h(dup.stage)}) into it?</p>
     <p class="muted">All activities, support tickets, tasks, WhatsApp messages, and deals from ${h(dup.name)} will be moved to ${h(primary.name)}, and the duplicate record will be removed.</p>`,
    () =>
      saved(
        "mergeLeads",
        {
          primaryId: primary.id,
          duplicateId: dup.id,
          primaryVersion: primary.version,
          duplicateVersion: dup.version,
        },
        `Merged ${dup.name} into ${primary.name}.`,
      ),
    "Merge records",
    { confirm: "alert" },
  );
}

export function erasePiiDialog(leadId) {
  const l = lead(leadId);
  if (!l) return;
  showDialog(
    `Erase PII (DPDP) · ${l.name}`,
    `<p class="muted">Permanently anonymizes name, phone, email, broker notes, and support message PII while preserving financial sales &amp; receipt ledger integrity.</p>` +
      inputField("Type ERASE to confirm", "confirm", "", "text", 'required placeholder="ERASE"'),
    (f) =>
      saved(
        "eraseTraderPii",
        { leadId: l.id, confirm: f.confirm },
        "Trader PII permanently anonymized under DPDP.",
      ),
    "Erase PII",
    { confirm: "alert", danger: true },
  );
}
