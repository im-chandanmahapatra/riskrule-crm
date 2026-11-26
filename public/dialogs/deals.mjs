import { safe as h } from "../lib/ui-model.mjs";
import { saved, showDialog } from "../core/dialog.mjs";
import { labelPlot, lead, plot } from "../core/state-selectors.mjs";
import { data } from "../core/state.mjs";
import { badge, money } from "../lib/format.mjs";
import { empty, inputField, selectField } from "../lib/html.mjs";
import { dayKey } from "../lib/ui-model.mjs";

export function reserveDialog(id) {
  const held = new Set(
    data.reservations
      .filter((r) => ["Pending", "Approved"].includes(r.status))
      .map((r) => r.plotId),
  );
  const available = data.plots.filter(
    (p) => p.status === "Available" && !held.has(p.id),
  );
  if (!available.length) {
    showDialog(
      "Request reservation",
      empty("Every plot is reserved or sold.", "No plots available"),
    );
    return;
  }
  const l = lead(id);
  showDialog(
    "Request reservation",
    '<p class="subtitle">' +
      h(l.name) +
      "</p>" +
      selectField(
        "Plot",
        "plotId",
        available.map((p) => [p.id, p.name + " · " + p.code + " · " + money(p.price)]),
        l.plotId,
      ) +
      '<p class="muted">An approver reviews the request before the plot is held.</p>',
    (f) => saved("reserve", { ...f, leadId: id }, "Request sent for approval."),
    "Send request",
  );
}

export function reservationDialog(key) {
  const [id, decision] = key.split("|"),
    r = data.reservations.find((x) => x.id === id);
  const title = {
    approve: "Approve reservation",
    extend: "Extend reservation",
    sell: "Confirm sale",
    release: "Release plot?",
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
    release: "The plot returns to Available and the deal moves back to Qualified.",
    withdraw: "The request is cancelled and the deal moves back to Qualified.",
    decline: "The plot stays available and the deal moves back to Qualified.",
  }[decision];
  showDialog(
    title,
    context +
      (explain ? '<p class="muted">' + h(explain) + "</p>" : "") +
      (decision === "sell"
        ? '<div class="form-grid">' +
          inputField(
            "Agreed sale price (₹)",
            "amount",
            plot(r.plotId)?.price,
            "number",
            'required min="0" step="0.01"',
          ) +
          inputField("Sale date", "soldOn", dayKey(), "date", 'required max="' + dayKey() + '"') +
          "</div>"
        : "") +
      (needDate
        ? inputField(
            "Review date",
            "reviewDate",
            r.reviewDate || "",
            "date",
            'required min="' + dayKey() + '"',
            "Approvers are reminded to review the hold on this date.",
          )
        : ""),
    (f) => {
      if (needDate && !f.reviewDate) throw new Error("Choose a review date.");
      return saved(
        "reservation",
        { ...f, id, decision, previousReviewDate: r.reviewDate },
        { approve: "Reservation approved.", extend: "Reservation extended.", sell: "Sale confirmed.", release: "Plot released.", withdraw: "Request withdrawn.", decline: "Request declined." }[decision],
      );
    },
    destructive ? title.replace("?", "").split(" ")[0] : title,
    destructive ? { confirm: "help", danger: true } : {},
  );
}

export function plotDialog(id) {
  const p = plot(id) || {};
  const fields =
    inputField("Plot code", "code", p.code, "text", 'required maxlength="40"') +
    inputField("Plot name", "name", p.name, "text", 'required maxlength="150"') +
    inputField(
      "Price (INR)",
      "price",
      p.price,
      "number",
      'required min="0" step="0.01"',
    ) +
    inputField("Website listing ID", "externalId", p.externalId, "text", "", "Needed to deliver this plot to the portal.");
  showDialog(
    id ? "Edit plot" : "Add plot",
    '<div class="form-grid">' + fields + "</div>",
    (f) => {
      if (!f.code.trim() || !f.name.trim() || f.price === "")
        throw new Error("Enter the plot code, name and price.");
      return saved(
        "savePlot",
        { ...f, id, plotId: id, price: Number(f.price), version: p.version },
        "Plot saved.",
      );
    },
  );
}

export function publishDialog(id) {
  const p = plot(id);
  showDialog(
    "Publish listing",
    '<p class="subtitle">' +
      h(p.name) +
      " · " +
      h(p.code) +
      '</p><div class="kv"><strong>Price</strong>' +
      money(p.price) +
      '</div><div class="kv"><strong>Availability</strong>' +
      badge(p.status) +
      '</div><p class="muted">Only the price and availability shown here are sent to the website.</p>',
    () =>
      saved(
        "publish",
        { plotId: id, version: p.version },
        "Listing approved for publication.",
      ),
    "Publish listing",
  );
}

