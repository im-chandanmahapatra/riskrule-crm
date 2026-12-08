import { safe as h } from "../lib/ui-model.mjs";
import { saved, showDialog } from "../core/dialog.mjs";
import { dialog } from "../core/dom.mjs";
import { labelPlot, lead, plot } from "../core/state-selectors.mjs";
import { data } from "../core/state.mjs";
import { badge, money } from "../lib/format.mjs";
import { empty, inputField, selectField } from "../lib/html.mjs";
import { dayKey } from "../lib/ui-model.mjs";

export function reserveDialog(id) {
  const heldCounts = new Map();
  for (const r of data.reservations) {
    if (["Pending", "Approved"].includes(r.status))
      heldCounts.set(r.plotId, (heldCounts.get(r.plotId) || 0) + 1);
  }
  const available = data.plots.filter((p) => {
    if (p.status !== "Available") return false;
    if (p.planType !== "limited") return true;
    const limit = p.seatLimit ?? 1;
    return (p.seatsUsed || 0) + (heldCounts.get(p.id) || 0) < limit;
  });
  if (!available.length) {
    showDialog(
      "Request deal approval",
      empty("Every plan allocation is currently held or closed.", "No plans available"),
    );
    return;
  }
  const l = lead(id);
  showDialog(
    "Request deal approval",
    '<p class="subtitle">' +
      h(l.name) +
      "</p>" +
      selectField(
        "Plan",
        "plotId",
        available.map((p) => [p.id, p.name + " · " + p.code + " · " + money(p.price)]),
        l.plotId,
      ) +
      '<p class="muted">An approver reviews the request before the plan allocation is held.</p>',
    (f) => saved("reserve", { ...f, leadId: id }, "Deal request sent for approval."),
    "Send request",
  );
}

export function reservationDialog(key) {
  const [id, decision] = key.split("|"),
    r = data.reservations.find((x) => x.id === id);
  const title = {
    approve: "Approve deal",
    extend: "Extend hold",
    sell: "Confirm subscription",
    release: "Release allocation?",
    withdraw: "Withdraw request?",
    decline: "Decline request?",
  }[decision];
  const destructive = ["release", "withdraw", "decline"].includes(decision);
  const needDate = ["approve", "extend"].includes(decision);
  const context =
    "<p" +
    (destructive ? "" : ' class="subtitle"') +
    ">" +
    h(labelPlot(r.plotId)) +
    " · " +
    h(lead(r.leadId)?.name) +
    "</p>";
  const explain = {
    release: "The plan returns to Available and the trader deal moves back to Qualified.",
    withdraw: "The request is cancelled and the trader deal moves back to Qualified.",
    decline: "The plan stays available and the trader deal moves back to Qualified.",
  }[decision];
  showDialog(
    title,
    context +
      (explain ? '<p class="muted">' + h(explain) + "</p>" : "") +
      (decision === "sell"
        ? '<div class="form-grid">' +
          inputField(
            "Agreed amount (₹)",
            "amount",
            plot(r.plotId)?.price,
            "number",
            'required min="0" step="0.01"',
          ) +
          inputField("Confirmation date", "soldOn", dayKey(), "date", 'required max="' + dayKey() + '"') +
          "</div>"
        : "") +
      (needDate
        ? inputField(
            "Review date",
            "reviewDate",
            r.reviewDate || "",
            "date",
            'required min="' + dayKey() + '"',
            "Approvers are reminded to review this hold on this date.",
          )
        : ""),
    (f) => {
      if (needDate && !f.reviewDate) throw new Error("Choose a review date.");
      return saved(
        "reservation",
        { ...f, id, decision, previousReviewDate: r.reviewDate },
        { approve: "Deal approved.", extend: "Hold extended.", sell: "Subscription confirmed.", release: "Allocation released.", withdraw: "Request withdrawn.", decline: "Request declined." }[decision],
      );
    },
    destructive ? title.replace("?", "").split(" ")[0] : title,
    destructive ? { confirm: "help", danger: true } : {},
  );
}

export function plotDialog(id) {
  const p = plot(id) || {};
  const planType = p.planType || "unlimited";
  const fields =
    inputField("Plan code", "code", p.code, "text", 'required maxlength="40"') +
    inputField("Plan name", "name", p.name, "text", 'required maxlength="150"') +
    inputField(
      "Price (INR)",
      "price",
      p.price,
      "number",
      'required min="0" step="0.01"',
    ) +
    selectField(
      "Plan type",
      "planType",
      [
        ["unlimited", "Unlimited SaaS plan"],
        ["limited", "Limited seat allocation"],
      ],
      planType,
    ) +
    inputField(
      "Seat limit",
      "seatLimit",
      p.seatLimit ?? "",
      "number",
      'min="1" max="100000" step="1"',
      "Used only for limited seat allocations.",
    ) +
    inputField("riskrule.in Plan ID", "externalId", p.externalId, "text", "", "Needed to sync this plan to riskrule.in.");
  showDialog(
    id ? "Edit plan" : "Add plan",
    '<div class="form-grid">' + fields + "</div>",
    (f) => {
      if (!f.code.trim() || !f.name.trim() || f.price === "")
        throw new Error("Enter the plan code, name and price.");
      return saved(
        "savePlot",
        {
          ...f,
          id,
          plotId: id,
          price: Number(f.price),
          seatLimit: f.planType === "limited" ? f.seatLimit : "",
          version: p.version,
        },
        "Plan saved.",
      );
    },
  );
  const typeSelect = dialog.querySelector("select[name=planType]");
  const seatInput = dialog.querySelector("input[name=seatLimit]");
  const syncSeatField = () => {
    if (!typeSelect || !seatInput) return;
    const isLimited = typeSelect.value === "limited";
    seatInput.disabled = !isLimited;
    seatInput.required = isLimited;
    const wrap = seatInput.closest("label");
    if (wrap) wrap.hidden = !isLimited;
  };
  typeSelect?.addEventListener("change", syncSeatField);
  syncSeatField();
}

export function publishDialog(id) {
  const p = plot(id);
  showDialog(
    "Publish plan to riskrule.in",
    '<p class="subtitle">' +
      h(p.name) +
      " · " +
      h(p.code) +
      '</p><div class="kv"><strong>Price</strong>' +
      money(p.price) +
      '</div><div class="kv"><strong>Availability</strong>' +
      badge(p.status === "Sold" ? "Allocated" : p.status) +
      '</div><p class="muted">Only the approved INR price and availability shown here sync to riskrule.in.</p>',
    () =>
      saved(
        "publish",
        { plotId: id, version: p.version },
        "Plan approved for publication to riskrule.in.",
      ),
    "Publish plan",
  );
}

