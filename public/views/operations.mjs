import { safe as h, dayKey } from "../lib/ui-model.mjs";

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const money = (paise) => currency.format(paise / 100);
const dayBefore = (value) => {
  const d = new Date(value + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
const section = (title, body) =>
  '<section class="panel"><h2>' + h(title) + "</h2>" + body + "</section>";
export function operationsUI({
  workspace,
  btn,
  table,
  row,
  badge,
  date,
  empty,
  inputField,
  selectField,
  textField,
  showDialog,
  saved,
}) {
  const entitled = () => ["Owner", "Manager"].includes(workspace().me.role);
  let rentalView = "Accounts";
  const activePeople = () => {
    const { users, me } = workspace();
    return users.filter(
      (u) => u.active && (me.role === "Owner" || u.team === me.team),
    );
  };
  const names = (list) => list.map((u) => [u.id, u.name]);
  const required = "required";
  const fields = (...items) =>
    '<div class="form-grid">' + items.join("") + "</div>";
  function tasks() {
    const { tasks, me } = workspace();
    const today = dayKey();
    if (!tasks.length)
      return empty(
        "Create a task for yourself or assign work to your team.",
        "No tasks yet",
        btn("Add task", "task", "", true),
      );
    return (
      '<div class="task-board">' +
      ["Open", "In progress", "Done"]
        .map((status, index) => {
          const records = tasks.filter((t) => t.status === status);
          const cards = records
            .map((t) => {
              const overdue = t.status !== "Done" && t.due < today;
              const next =
                status === "Open"
                  ? "In progress"
                  : status === "In progress"
                    ? "Done"
                    : "";
              return (
                '<article class="task-card' +
                (overdue ? " overdue" : "") +
                '"><div class="task-meta"><span>' +
                h(t.propertyName || "General task") +
                "</span>" +
                (overdue
                  ? badge("Overdue")
                  : "<time>" + h(date(t.due)) + "</time>") +
                "</div><h3>" +
                h(t.title) +
                "</h3>" +
                (t.description ? "<p>" + h(t.description) + "</p>" : "") +
                "<dl><div><dt>Due</dt><dd>" +
                h(date(t.due)) +
                "</dd></div><div><dt>Assigned to</dt><dd>" +
                h(t.assigneeName) +
                "</dd></div><div><dt>Assigned by</dt><dd>" +
                h(t.creatorName) +
                '</dd></div></dl><div class="actions">' +
                (next
                  ? btn(
                      next === "Done" ? "Mark done" : "Start",
                      "quickStatus",
                      t.id + "|" + next,
                      next === "Done",
                    )
                  : "") +
                btn("Status", "taskStatus", t.id) +
                (entitled() || (t.creatorId === me.id && t.assigneeId === me.id)
                  ? btn("Edit", "task", t.id, "ghost")
                  : "") +
                "</div></article>"
              );
            })
            .join("");
          return (
            '<section class="task-column"><header><span class="swatch tone-' +
            index +
            '"></span><h2>' +
            status +
            "</h2><small>" +
            records.length +
            "</small></header>" +
            (cards || '<p class="lane-empty">No tasks</p>') +
            "</section>"
          );
        })
        .join("") +
      "</div>"
    );
  }
  function taskDialog(id, propertyId = "") {
    const { tasks, properties, tickets = [], me } = workspace();
    const t = tasks.find((t) => t.id === id);
    const people = entitled() ? activePeople() : [me];
    const openTks = tickets.filter((tk) => tk.status !== "Closed");
    showDialog(
      t ? "Edit task" : propertyId ? "New support ticket" : "New task",
      fields(
        inputField("Task", "title", t?.title, "text", required),
        selectField(
          "Priority",
          "priority",
          [
            ["High", "High"],
            ["Medium", "Medium"],
            ["Low", "Low"],
          ],
          t?.priority || "Medium",
        ),
        selectField(
          "Assigned to",
          "assigneeId",
          names(people),
          t?.assigneeId || me.id,
        ),
        inputField("Due date", "due", t?.due || dayKey(), "date", required),
        openTks.length
          ? selectField(
              "Linked Support Ticket (optional)",
              "ticketId",
              openTks.map((tk) => [tk.id, `${tk.code} · ${tk.customerName}`]),
              t?.ticketId || "",
              "None",
            )
          : "",
        entitled()
          ? selectField(
              "Account / Desk",
              "propertyId",
              names(properties),
              t?.propertyId || propertyId,
              "General task",
            )
          : "",
        textField("Work details", "description", t?.description || ""),
      ),
      (f) =>
        saved("task", { ...f, id: t?.id, version: t?.version }, "Task saved."),
    );
  }
  async function quickStatus(key) {
    const [id, status] = key.split("|");
    const task = workspace().tasks.find((t) => t.id === id);
    await saved(
      "taskStatus",
      { id, status, version: task.version },
      status === "Done" ? "Task completed." : "Task started.",
    );
  }
  function statusDialog(id) {
    const task = workspace().tasks.find((t) => t.id === id);
    showDialog(
      task.title,
      selectField(
        "Status",
        "status",
        ["Open", "In progress", "Done"].map((s) => [s, s]),
        task.status,
      ),
      (f) =>
        saved(
          "taskStatus",
          { ...f, id, version: task.version },
          "Task updated.",
        ),
    );
  }
  function targets() {
    const { targets, me } = workspace();
    const manage =
      entitled() || (me.role === "HR" && me.grants.includes("staff"));
    return section(
      "Monthly activity targets",
      table(
        [
          "Month",
          "Team member",
          "Activity",
          "Completed",
          "Goal",
          "Progress",
          ...(manage ? [""] : []),
        ],
        targets.map((t) =>
          row([
            h(t.month),
            h(t.assigneeName),
            h(t.metric),
            t.actual,
            t.goal,
            '<div class="goal-progress"><progress class="'+(t.actual>=t.goal?'complete':'')+'" aria-label="Target progress" value="'+Math.min(t.actual,t.goal)+'" max="'+t.goal+'"></progress><span>'+Math.round((t.actual / t.goal) * 100)+'%</span></div>',
            ...(manage ? [btn("Edit", "target", t.id)] : []),
          ]),
        ),
        "No targets yet. Progress is calculated from logged calls, follow-ups, product demos and confirmed subscriptions.",
      ),
    );
  }
  function targetDialog(id) {
    const t = workspace().targets.find((t) => t.id === id);
    const context = t
      ? "<p>" +
        h(t.assigneeName) +
        " · " +
        h(t.month) +
        " · " +
        h(t.metric) +
        "</p>"
      : fields(
          selectField("Team member", "assigneeId", names(activePeople())),
          inputField("Month", "month", dayKey().slice(0, 7), "month", required),
          selectField(
            "Activity",
            "metric",
            ["Call", "Product demo", "Follow-up", "Closed sale"].map((x) => [
              x,
              x,
            ]),
          ),
        );
    showDialog(
      t ? "Edit monthly target" : "Set monthly target",
      context +
        inputField(
          "Target count",
          "goal",
          t?.goal,
          "number",
          'required min="1" max="100000" step="1"',
        ),
      (f) =>
        saved(
          "target",
          t
            ? {
                ...f,
                assigneeId: t.assigneeId,
                month: t.month,
                metric: t.metric,
                version: t.version,
              }
            : f,
          "Target saved.",
        ),
    );
  }
  const rentalName = (id) =>
    workspace().properties.find((p) => p.id === id)?.name || "Account";
  function rentals() {
    const { properties, leases, dues, payments, tasks } = workspace(),
      today = dayKey();
    const leaseMap = new Map(leases.map((l) => [l.id, l]));
    const propertyRows = properties.map((p) => {
      const occupied = leases.find(
        (l) =>
          l.propertyId === p.id && l.startDate <= today && l.endDate >= today,
      );
      return row([
        "<strong>" + h(p.name) + "</strong><small>" + h(p.address) + "</small>",
        h(p.team),
        badge(occupied ? "Active" : "No active term") +
          (occupied
            ? "<small>" +
              h(occupied.tenant) +
              " · until " +
              h(date(occupied.endDate)) +
              "</small>"
            : ""),
        '<div class="actions">' +
          (occupied ? "" : btn("Add subscription", "lease", p.id, true)) +
          btn("Support ticket", "maintenance", p.id) +
          btn("Edit", "property", p.id, "ghost") +
          "</div>",
      ]);
    });
    const dueRows = dues
      .filter((d) => d.balance > 0)
      .map((d) => {
        const l = leaseMap.get(d.leaseId);
        const state =
          d.due < today ? "Overdue" : d.due === today ? "Due" : "Upcoming";
        return row([
          h(rentalName(l.propertyId)),
          h(l.tenant) + "<small>" + h(l.contact) + "</small>",
          date(d.due) + '<small class="mono-code">' + h(d.period) + "</small>",
          badge(d.paid ? "Partly paid" : state) +
            (d.paid ? "<small>" + h(state) + "</small>" : ""),
          '<span class="mono-code">' + money(d.paid) + "</span>",
          '<span class="mono-code">' + money(d.balance) + "</span>",
          btn(
            "Record payment",
            "rentPayment",
            l.id + "|" + d.period,
            d.due <= today,
          ),
        ]);
      });
    const sections = {
      Accounts: () =>
        section(
          "Managed accounts & prop desks",
          table(
            ["Account / Desk", "Managing team", "Status", "Actions"],
            propertyRows,
            "Add your first managed account or prop desk to schedule recurring billing.",
          ),
        ),
      "Renewals due": () =>
        section(
          "Outstanding renewals",
          table(
            ["Account", "Subscriber", "Due date", "Status", "Paid", "Balance", ""],
            dueRows,
            "No outstanding renewals.",
          ),
        ),
      Subscriptions: () =>
        section(
          "Recurring subscriptions",
          table(
            ["Account", "Subscriber", "Term", "Monthly fee", ""],
            leases.map((l) =>
              row([
                h(rentalName(l.propertyId)),
                "<strong>" +
                  h(l.tenant) +
                  "</strong><small>" +
                  h(l.contact) +
                  "</small>",
                date(l.startDate) +
                  " – " +
                  date(l.endDate) +
                  (l.endDate < today
                    ? "<small>Ended</small>"
                    : l.startDate > today
                      ? "<small>Starts later</small>"
                      : ""),
                '<span class="mono-code">' + money(l.rent) + "</span>",
                '<div class="actions">' +
                  btn("Renew", "renewLease", l.id) +
                  (l.endDate > today
                    ? btn("End early", "endLease", l.id, "danger")
                    : "") +
                  "</div>",
              ]),
            ),
            "No recurring subscriptions recorded.",
          ),
        ),
      Support: () =>
        section(
          "Onboarding & support tickets",
          table(
            ["Account", "Ticket", "Assigned to", "Due", "Status", ""],
            tasks
              .filter((t) => t.propertyId)
              .map((t) =>
                row([
                  h(t.propertyName),
                  h(t.title),
                  h(t.assigneeName),
                  date(t.due),
                  badge(t.status),
                  btn("Update status", "taskStatus", t.id, "ghost"),
                ]),
              ),
            "No support tickets.",
          ),
        ),
      Receipts: () =>
        section(
          "Payment receipts",
          table(
            [
              "Account",
              "Subscriber",
              "Billing month",
              "Date received",
              "Razorpay / Ref",
              "Amount",
              "Status",
            ],
            payments.map((r) => {
              const l = leaseMap.get(r.leaseId);
              return row([
                h(rentalName(l.propertyId)),
                h(l.tenant),
                '<span class="mono-code">' + h(r.period) + "</span>",
                date(r.paidOn),
                '<span class="mono-code">' + h(r.reference) + "</span>",
                '<span class="mono-code">' + money(r.amount) + "</span>",
                r.reversalReason
                  ? badge("Reversed") + "<small>" + h(r.reversalReason) + "</small>"
                  : btn("Reverse", "reverseReceipt", r.id, "danger"),
              ]);
            }),
            "No payments recorded.",
          ),
        ),
    };
    const balances = dues.filter((d) => d.due <= today && d.balance > 0);
    const activeLeases = leases.filter((l) => l.startDate <= today && l.endDate >= today);
    const figures = [
      ["Managed accounts", properties.length],
      ["Active terms", activeLeases.length],
      ["Renewals due", money(balances.reduce((sum, d) => sum + d.balance, 0))],
      ["Open tickets", tasks.filter((t) => t.propertyId && t.status !== "Done").length],
    ];
    return (
      '<div class="summary-strip">' +
      figures
        .map(([label, value]) => "<div><small>" + label + "</small><strong>" + h(value) + "</strong></div>")
        .join("") +
      '</div><div class="section-nav" role="group" aria-label="Billing views">' +
      Object.keys(sections)
        .map(
          (k) =>
            '<button type="button" data-op="rentView" data-id="' +
            k +
            '" aria-pressed="' +
            (rentalView === k) +
            '">' +
            k +
            "</button>",
        )
        .join("") +
      "</div>" +
      sections[rentalView]()
    );
  }
  function propertyDialog(id) {
    const { properties, me } = workspace(),
      p = properties.find((p) => p.id === id);
    showDialog(
      p ? "Edit managed account" : "Add managed account",
      fields(
        inputField("Account or desk name", "name", p?.name, "text", required),
        inputField("Desk / city / broker notes", "address", p?.address, "text", required),
        inputField(
          "Managing team",
          "team",
          p?.team || me.team,
          "text",
          p || me.role !== "Owner" ? "readonly" : required,
        ),
      ),
      (f) =>
        saved(
          "property",
          { ...f, id: p?.id, version: p?.version },
          "Account saved.",
        ),
    );
  }
  function leaseDialog(propertyId) {
    showDialog(
      "New subscription · " + rentalName(propertyId),
      fields(
        inputField("Subscriber name", "tenant", "", "text", required),
        inputField("Subscriber email or phone", "contact", "", "text", required),
        inputField("Start date", "start", dayKey(), "date", required),
        inputField("End date", "end", "", "date", required),
        inputField(
          "Monthly fee (₹)",
          "rent",
          "",
          "number",
          'required min="0.01" step="0.01"',
        ),
      ) +
        "<p>Billing is due monthly on the subscription start day, or the last day of a shorter month.</p>",
      (f) => saved("lease", { ...f, propertyId }, "Subscription created."),
    );
  }
  function endDialog(id) {
    const l = workspace().leases.find((l) => l.id === id);
    const latest = dayBefore(l.endDate);
    const suggested = dayKey() <= latest ? dayKey() : latest;
    showDialog(
      "End subscription · " + l.tenant,
      inputField(
        "Last active date",
        "end",
        suggested < l.startDate ? l.startDate : suggested,
        "date",
        'required min="' + h(l.startDate) + '" max="' + h(latest) + '"',
      ) +
        '<p class="muted">Future billing instalments after this date are removed. Paid periods must stay within the term.</p>',
      (f) =>
        saved("endLease", { ...f, id, version: l.version }, "Subscription updated."),
      "Confirm end date",
    );
  }
  function paymentDialog(key) {
    const [leaseId, period] = key.split("|");
    const d = workspace().dues.find(
      (d) => d.leaseId === leaseId && d.period === period,
    );
    const requestId = crypto.randomUUID();
    showDialog(
      "Record subscription payment",
      fields(
        inputField("Billing month", "period", period, "text", "readonly"),
        inputField(
          "Amount received (₹)",
          "amount",
          (d.balance / 100).toFixed(2),
          "number",
          'required min="0.01" step="0.01"',
        ),
        inputField("Date received", "paidOn", dayKey(), "date", required),
        inputField(
          "Razorpay order / UTR reference",
          "reference",
          "",
          "text",
          required,
        ),
      ),
      (f) =>
        saved("rentPayment", { ...f, leaseId, requestId }, "Receipt recorded."),
      "Record payment",
    );
  }
  function renewDialog(id) {
    const l = workspace().leases.find((l) => l.id === id);
    showDialog(
      "Renew subscription · " + l.tenant,
      inputField("New end date", "end", l.endDate, "date", required) +
        "<p>Renew at the current monthly fee of " +
        money(l.rent) +
        ".</p>",
      (f) =>
        saved("renewLease", { ...f, id, version: l.version }, "Subscription renewed."),
    );
  }
  function reverseDialog(id) {
    const r = workspace().payments.find((p) => p.id === id);
    showDialog(
      "Reverse receipt",
      "<p>" +
        h(r.reference) +
        " · " +
        money(r.amount) +
        "</p>" +
        inputField("Reason for correction", "reason", "", "text", required),
      (f) => saved("reverseReceipt", { ...f, id }, "Receipt reversed."),
      "Reverse receipt",
      { confirm: "alert", danger: true },
    );
  }
  return {
    setRentalView(view) {
      if (["Accounts", "Renewals due", "Subscriptions", "Support", "Receipts"].includes(view))
        rentalView = view;
    },
    views: { Tasks: tasks, Targets: targets, "Billing & Desks": rentals },
    actions: {
      task: taskDialog,
      taskStatus: statusDialog,
      target: targetDialog,
      property: propertyDialog,
      lease: leaseDialog,
      endLease: endDialog,
      renewLease: renewDialog,
      rentPayment: paymentDialog,
      reverseReceipt: reverseDialog,
      maintenance: (id) => taskDialog("", id),
      quickStatus,
    },
  };
}
