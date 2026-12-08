import { safe as h } from "../lib/ui-model.mjs";
import { labelPlot, lead } from "../core/state-selectors.mjs";
import { data, permission } from "../core/state.mjs";
import { date, money } from "../lib/format.mjs";
import { btn, row, summaryStrip, table } from "../lib/html.mjs";
import { personCell } from "./shared.mjs";

export function reports() {
  const sources = new Map();
  for (const l of data.leads) {
    const stats = sources.get(l.source) || { total: 0, won: 0 };
    stats.total++;
    stats.won += Number(l.stage === "Won");
    sources.set(l.source, stats);
  }
  const totals = data.hrTotals || {};
  const value = data.sales.reduce((sum, s) => sum + s.amount, 0);
  const won = data.leads.filter((l) => l.stage === "Won").length;
  const closedDeals =
    '<section class="panel"><div class="section-head"><h2>Confirmed subscriptions</h2>' +
    (data.sales.length
      ? btn("Export CSV", "exportSales", "", false, "download")
      : "") +
    "</div>" +
    table(
      ["Trader", "Plan", "Confirmed date", "Amount", "Credited to"],
      data.sales.map((s) =>
        row([
          h(lead(s.leadId)?.name),
          h(labelPlot(lead(s.leadId)?.plotId)),
          date(s.soldOn),
          '<span class="mono-code">' + money(s.amount) + "</span>",
          personCell(s.creditedTo, "Team member"),
        ]),
      ),
      "Confirmed upgrades from Subscriptions appear here.",
    ) +
    (data.sales.length
      ? '<p class="table-total">Total confirmed revenue · ' + money(value) + "</p>"
      : "") +
    "</section>";
  return (
    summaryStrip([
      ["Recorded revenue", money(value)],
      ["Confirmed upgrades", data.sales.length],
      ["Enquiries", data.leads.length],
      [
        "Conversion",
        (data.leads.length ? Math.round((100 * won) / data.leads.length) : 0) +
          "%",
      ],
    ]) +
    closedDeals +
    `<section class="panel"><h2>Enquiries by source</h2>${table(
      ["Source", "Enquiries", "Confirmed upgrades", "Conversion"],
      [...sources]
        .sort((a, b) => b[1].total - a[1].total)
        .map(([s, v]) => {
          const pct = Math.round((100 * v.won) / v.total);
          return row([
            h(s),
            v.total,
            v.won,
            `<div class="goal-progress"><progress aria-label="Conversion for ${h(s)}" value="${pct}" max="100"></progress><span>${pct}%</span></div>`,
          ]);
        }),
      "No enquiries in the reporting period.",
    )}</section>${permission.hr ? `<section class="panel"><h2>Team activity totals</h2>${table(["Traders", "Follow-ups", "Demos"], [row([h(totals.leads ?? 0), h(totals.followUps ?? 0), h(totals.visits ?? 0)])])}</section>` : ""}`
  );
}

