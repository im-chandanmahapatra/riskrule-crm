import { safe as h } from "../lib/ui-model.mjs";
import { data, requestFilter } from "../core/state.mjs";
import { badge, date, moment, money } from "../lib/format.mjs";
import { btn, empty, row, summaryStrip, table } from "../lib/html.mjs";

export function employeeRequestsView() {
  const all = (data.employeeRequests || []).filter(
    (r) => r.employeeId === data.me.id,
  );
  const pending = all.filter((r) => r.status === "Pending");
  const approved = all.filter((r) => r.status === "Approved");
  const rejected = all.filter((r) => r.status === "Rejected");
  const filtered =
    requestFilter === "All"
      ? all
      : all.filter((r) => r.status === requestFilter);

  const tabs = `<div class="pill-tabs" role="group" aria-label="Filter employee requests">${[
    ["All", `All (${all.length})`],
    ["Pending", `Pending (${pending.length})`],
    ["Approved", `Approved (${approved.length})`],
    ["Rejected", `Rejected (${rejected.length})`],
    ["Withdrawn", `Withdrawn (${all.filter((r) => r.status === "Withdrawn").length})`],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" data-op="requestFilter" data-id="${id}" aria-pressed="${requestFilter === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  const rows = filtered.map((r) => {
    const meta =
      r.kind === "Leave"
        ? [
            r.leaveType || "Leave",
            r.startDate ? `${date(r.startDate)} – ${date(r.endDate || r.startDate)}` : "",
            r.daysCount ? `${r.daysCount} day${r.daysCount === 1 ? "" : "s"}` : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : r.kind === "Expense" && r.amount
          ? money(r.amount)
          : r.startDate
            ? date(r.startDate)
            : "—";
    return row([
      `<strong>${h(r.subject)}</strong><small>${h(r.details.slice(0, 100))}</small>`,
      badge(r.kind),
      h(meta),
      badge(r.status) +
        (r.reviewerName
          ? `<small>By ${h(r.reviewerName)}${r.reviewNote ? " · " + h(r.reviewNote) : ""}</small>`
          : ""),
      h(moment(r.createdAt)),
      r.status === "Pending"
        ? btn("Withdraw", "withdrawRequest", r.id + "|" + r.version, "danger")
        : "",
    ]);
  });

  return (
    summaryStrip([
      ["Pending Review", pending.length],
      ["Approved", approved.length],
      ["Rejected", rejected.length],
      ["Total Submitted", all.length],
    ]) +
    `<section class="panel"><div class="section-head"><h2>My HR &amp; Operational Requests</h2>${btn("New request", "newRequest", "", true, "plus")}</div>${tabs}${
      rows.length
        ? table(
            ["Request", "Type", "Dates / Amount", "Status & HR Review", "Submitted", "Actions"],
            rows,
          )
        : empty(
            "Submit leave applications, shift swaps, expense claims, IT access requests, or HR questions here.",
            "No requests yet",
            btn("Submit request", "newRequest", "", true, "plus"),
          )
    }</section>`
  );
}
