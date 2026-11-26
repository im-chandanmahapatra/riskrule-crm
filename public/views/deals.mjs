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
    sell: "Confirm sale",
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
        : "Client",
      h(labelPlot(r.plotId)) + "<small>" + h(plot(r.plotId)?.code || "") + "</small>",
      badge(r.status),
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
    ["Qualified", "Visit scheduled", "Offer", "Won"].includes(l.stage),
  );
  const count = (s) => data.reservations.filter((r) => r.status === s).length;
  return (
    summaryStrip([
      ["Pending approval", count("Pending")],
      ["Reserved", count("Approved")],
      ["Sold", count("Sold")],
      ["In pipeline", pipeline.filter((l) => l.stage !== "Won").length],
    ]) +
    `<section class="panel"><h2>Reservations</h2>${table(["Client", "Plot", "Status", "Review date", "Actions"], rows.slice(0, visibleRows("reservations")), "Reservation requests from client records appear here.")}${showMore("reservations", rows.length)}</section><section class="panel"><h2>Sales pipeline</h2>${table(
      ["Client", "Plot", "Stage", "Assigned to", ""],
      pipeline.slice(0, visibleRows("pipeline")).map((l) =>
        row([
          h(l.name),
          h(labelPlot(l.plotId)),
          badge(l.stage),
          personCell(l.assigneeId),
          btn("Open client", "open", l.id, "ghost"),
        ]),
      ),
      "Qualified enquiries and deals appear here.",
    )}${showMore("pipeline", pipeline.length)}</section>`
  );
}

export function inventory() {
  const records = data.plots.map((p) => {
    let delivery = "Awaiting approval";
    if (p.publishedVersion != null) {
      if (p.deliveredVersion === p.publishedVersion) delivery = "Delivered";
      else if (!data.portalEnabled) delivery = "Portal disconnected";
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
    return row([
      "<strong>" + h(p.name) + "</strong><small>" + h(p.code) + "</small>",
      money(p.price),
      badge(p.status),
      p.publishedStatus
        ? h(p.publishedStatus) +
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
      ["Available", "Reserved", "Sold"]
        .map((status) => [
          status,
          data.plots.filter((p) => p.status === status).length,
        ])
        .concat([
          [
            "Available value",
            money(
              data.plots
                .filter((p) => p.status === "Available")
                .reduce((s, p) => s + p.price, 0),
            ),
          ],
        ]),
    ) +
    '<section class="panel"><h2>Plot register</h2>' +
    (records.length
      ? table(
          [
            "Plot",
            "Price",
            "Internal status",
            "Approved listing",
            "Portal delivery",
            "Actions",
          ],
          records.slice(0, visibleRows("plots", 100)),
        ) +
        showMore("plots", records.length, 100)
      : empty(
          "Add plots one at a time or import a CSV.",
          "No plots yet",
          permission.owner ? btn("Add plot", "plot", "", true, "plus") : "",
        )) +
    "</section>"
  );
}

