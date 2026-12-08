import { safe as h } from "../lib/ui-model.mjs";
import { labelPlot, lead, person, plot } from "../core/state-selectors.mjs";
import { data, permission } from "../core/state.mjs";
import { badge, date, money } from "../lib/format.mjs";
import { btn, empty, row, summaryStrip, table } from "../lib/html.mjs";
import { dayKey } from "../lib/ui-model.mjs";
import { personCell, showMore, visibleRows } from "./shared.mjs";

export function deals() {
  const decisionLabel = {
    approve: "Approve",
    decline: "Decline",
    withdraw: "Withdraw",
    extend: "Extend",
    release: "Release",
    sell: "Confirm paid",
  };
  const rows = data.reservations.map((r) => {
    const l = lead(r.leadId),
      acts = [];
    if (r.status === "Pending") {
      if (permission.approve) acts.push("approve", "decline");
      if (
        permission.owner ||
        l?.assigneeId === data.me.id ||
        r.requester === data.me.id
      )
        acts.push("withdraw");
    }
    if (r.status === "Approved" && permission.approve)
      acts.push("sell", "extend", "release");
    const reviewDue =
      r.status === "Approved" && r.reviewDate && r.reviewDate <= dayKey();
    return row([
      l
        ? `<button class="name-button" data-op="open" data-id="${h(l.id)}">${h(l.name)}</button><small>Requested ${h(date(r.createdAt))} by ${h(person(r.requester)?.name || "team member")}</small>`
        : "Trader",
      h(labelPlot(r.plotId)) + '<small class="mono-code">' + h(plot(r.plotId)?.code || "") + "</small>",
      badge(r.status === "Sold" ? "Confirmed" : r.status),
      date(r.reviewDate) + (reviewDue ? "<small>Review due</small>" : ""),
      '<div class="actions">' +
        acts
          .map((a) =>
            btn(
              decisionLabel[a],
              "reservation",
              r.id + "|" + a,
              ["approve", "sell"].includes(a)
                ? true
                : ["decline", "release", "withdraw"].includes(a)
                  ? "danger"
                  : false,
            ),
          )
          .join("") +
        "</div>",
    ]);
  });
  const pipeline = data.leads.filter((l) =>
    ["Qualified", "Demo scheduled", "Proposal", "Won"].includes(l.stage),
  );
  const count = (s) => data.reservations.filter((r) => r.status === s).length;
  return (
    summaryStrip([
      ["Pending approval", count("Pending")],
      ["Reserved / Held", count("Approved")],
      ["Confirmed", count("Sold")],
      ["In pipeline", pipeline.filter((l) => l.stage !== "Won").length],
    ]) +
    `<section class="panel"><h2>Approval requests</h2>${table(["Trader", "Plan", "Status", "Review date", "Actions"], rows.slice(0, visibleRows("reservations")), "Upgrade and prop-desk approval requests from trader records appear here.")}${showMore("reservations", rows.length)}</section><section class="panel"><h2>Upgrade pipeline</h2>${table(
      ["Trader", "Plan", "Stage", "Assigned to", ""],
      pipeline.slice(0, visibleRows("pipeline")).map((l) =>
        row([
          h(l.name),
          h(labelPlot(l.plotId)),
          badge(l.stage),
          personCell(l.assigneeId),
          btn("Open trader", "open", l.id, "ghost"),
        ]),
      ),
      "Qualified traders and upgrade deals appear here.",
    )}${showMore("pipeline", pipeline.length)}</section>`
  );
}

export function inventory() {
  const records = data.plots.map((p) => {
    let delivery = "Awaiting approval";
    if (p.publishedVersion != null) {
      if (p.deliveredVersion === p.publishedVersion) delivery = "Delivered";
      else if (!data.portalEnabled) delivery = "Site disconnected";
      else delivery = p.externalId ? "Awaiting delivery" : "Mapping required";
    }
    const stale =
      p.publishedVersion != null && p.publishedVersion !== p.version;
    const actions = [
      permission.owner ? btn("Edit", "plot", p.id) : "",
      permission.publish
        ? btn(stale || p.publishedVersion == null ? "Publish" : "Republish", "publish", p.id, stale ? true : false)
        : "",
    ];
    const capacity =
      p.planType === "limited"
        ? '<span class="mono-code">' +
          h(p.seatsUsed || 0) +
          " / " +
          h(p.seatLimit ?? 1) +
          " seats</span>"
        : "Unlimited" +
          (p.seatsUsed ? "<small>" + h(p.seatsUsed) + " confirmed</small>" : "");
    return row([
      "<strong>" + h(p.name) + '</strong><small class="mono-code">' + h(p.code) + "</small>",
      '<span class="mono-code">' + money(p.price) + "</span>",
      capacity,
      badge(p.status === "Sold" ? "Allocated" : p.status),
      p.publishedStatus
        ? h(p.publishedStatus === "Sold" ? "Allocated" : p.publishedStatus) +
          "<small>" +
          money(p.publishedPrice) +
          (stale ? " · changes not yet published" : "") +
          "</small>"
        : "—",
      badge(delivery),
      '<div class="actions">' + actions.join("") + "</div>",
    ]);
  });
  return (
    summaryStrip(
      [
        ["Available", data.plots.filter((p) => p.status === "Available").length],
        ["Held", data.plots.filter((p) => p.status === "Reserved").length],
        ["Allocated", data.plots.filter((p) => p.status === "Sold").length],
        [
          "Active catalog value",
          money(
            data.plots
              .filter((p) => p.status === "Available")
              .reduce((s, p) => s + p.price, 0),
          ),
        ],
      ],
    ) +
    '<section class="panel"><h2>Plan catalog</h2>' +
    (records.length
      ? table(
          [
            "Plan",
            "Price",
            "Capacity",
            "Internal status",
            "Approved on site",
            "Website sync",
            "Actions",
          ],
          records.slice(0, visibleRows("plots", 100)),
        ) +
        showMore("plots", records.length, 100)
      : empty(
          "Add RiskRule plans one at a time or import a CSV.",
          "No plans yet",
          permission.owner ? btn("Add plan", "plot", "", true, "plus") : "",
        )) +
    "</section>"
  );
}

