import { safe as h, dayKey } from "../lib/ui-model.mjs";
import { saved, showDialog } from "../core/dialog.mjs";
import { data, set } from "../core/state.mjs";
import { lead, ticket } from "../core/state-selectors.mjs";
import {
  leaveTypes,
  requestKinds,
  ticketCategories,
  ticketChannels,
  ticketPriorities,
  ticketStatuses,
} from "../lib/constants.mjs";
import {
  checkField,
  inputField,
  selectField,
  textField,
} from "../lib/html.mjs";

const fields = (...items) => '<div class="form-grid">' + items.join("") + "</div>";

export function newTicketDialog(leadId = "") {
  const customer = leadId ? lead(leadId) : null;
  const staffList = (data.teamDirectory || data.users || []).filter((u) => u.active);
  const customerOptions = data.leads.map((l) => [
    l.id,
    `${l.name}${l.customerCode ? " (" + l.customerCode + ")" : ""}${l.email ? " · " + l.email : ""}`,
  ]);

  showDialog(
    customer ? "Raise support ticket · " + customer.name : "Raise support ticket",
    fields(
      !customer && customerOptions.length
        ? selectField(
            "Existing customer (optional)",
            "leadId",
            customerOptions,
            "",
            "New / unlisted customer",
          )
        : "",
      inputField(
        "Customer name",
        "customerName",
        customer?.name || "",
        "text",
        'required maxlength="150"',
      ),
      inputField(
        "Customer email",
        "customerEmail",
        customer?.email || "",
        "email",
      ),
      inputField(
        "Customer phone",
        "customerPhone",
        customer?.phone || "",
        "tel",
        'maxlength="60"',
      ),
      inputField(
        "Issue subject",
        "subject",
        "",
        "text",
        'required maxlength="200" placeholder="e.g. Broker sync failing for Dhan intraday fills"',
      ),
      selectField(
        "Issue category",
        "category",
        ticketCategories.map((c) => [c, c]),
        "Broker Synchronization",
      ),
      selectField(
        "Priority",
        "priority",
        ticketPriorities.map((p) => [p, p]),
        "High",
      ),
      selectField(
        "Channel",
        "channel",
        ticketChannels.map((c) => [c, c]),
        "In-App Support",
      ),
      inputField(
        "Broker / Platform (optional)",
        "broker",
        customer?.interest?.match(/Dhan|Angel One|Zerodha|Delta Exchange|Fyers/i)?.[0] || "",
        "text",
        'maxlength="120" placeholder="Dhan, Angel One, Zerodha…"',
      ),
      selectField(
        "Assign to",
        "assigneeId",
        staffList.map((u) => [u.id, `${u.name} · ${u.role}`]),
        data.me.id,
        "Leave unassigned in queue",
      ),
      textField("Issue description", "description", "", true),
    ),
    async (f) => {
      const selectedLeadId = leadId || f.leadId || null;
      const linked = selectedLeadId ? lead(selectedLeadId) : null;
      const customerName = f.customerName.trim() || linked?.name || "";
      if (!customerName) throw new Error("Enter the customer’s name.");
      if (!f.subject.trim()) throw new Error("Enter a short issue subject.");
      if (!f.description.trim()) throw new Error("Describe the customer issue.");
      await saved(
        "createTicket",
        {
          leadId: selectedLeadId,
          customerName,
          customerEmail: f.customerEmail.trim() || linked?.email || "",
          customerPhone: f.customerPhone.trim() || linked?.phone || "",
          subject: f.subject,
          category: f.category,
          priority: f.priority,
          channel: f.channel,
          broker: f.broker,
          assigneeId: f.assigneeId || null,
          assignToMe: false,
          description: f.description,
        },
        "Support ticket raised.",
      );
    },
    "Raise ticket",
  );
}

export function assignTicketDialog(id) {
  const t = ticket(id);
  if (!t) return;
  const staffList = (data.teamDirectory || data.users || []).filter((u) => u.active);
  showDialog(
    `Assign ${t.code}`,
    `<p class="subtitle">${h(t.customerName)} · ${h(t.subject)}</p>` +
      selectField(
        "Assign to",
        "assigneeId",
        staffList.map((u) => [u.id, `${u.name} (${u.role} · ${u.availability || "Available"})`]),
        t.assigneeId || data.me.id,
        "Unassigned",
      ),
    (f) =>
      saved(
        "updateTicket",
        { id: t.id, version: t.version, assigneeId: f.assigneeId || null },
        `${t.code} assignment updated.`,
      ),
    "Save assignment",
  );
}

export function editTicketDialog(id) {
  const t = ticket(id);
  if (!t) return;
  showDialog(
    `Update ${t.code}`,
    `<p class="subtitle">${h(t.customerName)} · ${h(t.subject)}</p>` +
      fields(
        selectField(
          "Status",
          "status",
          ticketStatuses.map((s) => [s, s]),
          t.status,
        ),
        selectField(
          "Priority",
          "priority",
          ticketPriorities.map((p) => [p, p]),
          t.priority,
        ),
        selectField(
          "Category",
          "category",
          ticketCategories.map((c) => [c, c]),
          t.category,
        ),
        inputField("Broker", "broker", t.broker || "", "text", 'maxlength="120"'),
        textField(
          "Resolution summary (required when Resolved or Closed)",
          "resolutionSummary",
          t.resolutionSummary || "",
          false,
        ),
      ),
    (f) =>
      saved(
        "updateTicket",
        {
          id: t.id,
          version: t.version,
          status: f.status,
          priority: f.priority,
          category: f.category,
          broker: f.broker,
          resolutionSummary: f.resolutionSummary,
        },
        `${t.code} updated.`,
      ),
    "Update ticket",
  );
}

export function resolveTicketDialog(id) {
  const t = ticket(id);
  if (!t) return;
  showDialog(
    `Resolve ${t.code}`,
    `<p class="subtitle">${h(t.customerName)} · ${h(t.subject)}</p>` +
      textField(
        "Resolution summary & root cause",
        "resolutionSummary",
        t.resolutionSummary || "",
        true,
      ) +
      selectField(
        "Target state",
        "status",
        [
          ["Resolved", "Resolved (awaiting customer confirmation)"],
          ["Closed", "Closed immediately"],
        ],
        "Resolved",
      ),
    (f) => {
      if (!f.resolutionSummary.trim())
        throw new Error("Enter a resolution summary before closing.");
      return saved(
        "updateTicket",
        {
          id: t.id,
          version: t.version,
          status: f.status,
          resolutionSummary: f.resolutionSummary,
        },
        `${t.code} marked ${f.status.toLowerCase()}.`,
      );
    },
    "Confirm resolution",
  );
}

export function escalateTicketDialog(id) {
  const t = ticket(id);
  if (!t) return;
  const authorities = (data.teamDirectory || data.users || []).filter(
    (u) => u.active && ["Owner", "Manager", "HR"].includes(u.role),
  );
  showDialog(
    `Escalate ${t.code}`,
    `<p class="subtitle">${h(t.customerName)} · ${h(t.subject)}</p>` +
      fields(
        selectField(
          "Escalate to",
          "escalatedTo",
          authorities.map((u) => [u.id, `${u.name} (${u.role})`]),
          authorities[0]?.id || "",
        ),
        selectField(
          "Priority",
          "priority",
          [
            ["High", "High (4h SLA)"],
            ["Urgent", "Urgent (2h SLA)"],
          ],
          t.priority === "Urgent" ? "Urgent" : "High",
        ),
        textField(
          "Escalation reason & diagnostic findings",
          "reason",
          "",
          true,
        ),
      ),
    (f) => {
      if (!f.escalatedTo) throw new Error("Select an authority to escalate to.");
      if (!f.reason.trim()) throw new Error("Provide the escalation reason.");
      return saved(
        "escalateTicket",
        {
          ticketId: t.id,
          version: t.version,
          escalatedTo: f.escalatedTo,
          priority: f.priority,
          reason: f.reason,
        },
        `${t.code} escalated.`,
      );
    },
    "Escalate ticket",
    { danger: true },
  );
}

export function taskForTicketDialog(ticketId) {
  const t = ticket(ticketId);
  if (!t) return;
  showDialog(
    `Create task · ${t.code}`,
    fields(
      inputField(
        "Task title",
        "title",
        `Follow up ${t.code}: ${t.customerName}`,
        "text",
        'required maxlength="200"',
      ),
      selectField(
        "Priority",
        "priority",
        [
          ["High", "High"],
          ["Medium", "Medium"],
          ["Low", "Low"],
        ],
        ["Urgent", "High"].includes(t.priority) ? "High" : "Medium",
      ),
      inputField("Due date", "due", dayKey(), "date", "required"),
      textField("Work details", "description", t.subject, false),
    ),
    (f) =>
      saved(
        "task",
        {
          title: f.title,
          description: f.description,
          due: f.due,
          priority: f.priority,
          assigneeId: data.me.id,
          ticketId: t.id,
          leadId: t.leadId || null,
        },
        "Linked task created.",
      ),
    "Create task",
  );
}

export function newDirectMessageDialog() {
  const peers = (data.teamDirectory || data.users || []).filter(
    (u) => u.active && u.id !== data.me.id,
  );
  showDialog(
    "Start private conversation",
    selectField(
      "Message colleague (Employee, Manager, HR, or Owner)",
      "peerId",
      peers.map((u) => [
        u.id,
        `${u.name} · ${u.role} (${u.team}) · ${u.availability || "Available"}`,
      ]),
    ),
    async (f) => {
      if (!f.peerId) throw new Error("Select a team member.");
      await saved(
        "createConversation",
        { kind: "direct", peerId: f.peerId },
        "Conversation ready.",
      );
      set({ teamTab: "messages" });
    },
    "Open chat",
  );
}

export function newGroupChannelDialog() {
  const peers = (data.teamDirectory || data.users || []).filter(
    (u) => u.active && u.id !== data.me.id,
  );
  showDialog(
    "Create team group conversation",
    fields(
      inputField(
        "Channel name",
        "name",
        "",
        "text",
        'required maxlength="80" placeholder="e.g. nifty-expiry-ops"',
      ),
      inputField(
        "Purpose (optional)",
        "description",
        "",
        "text",
        'maxlength="200"',
      ),
    ) +
      "<fieldset><legend>Add team members</legend>" +
      peers
        .map((u) =>
          checkField(`${u.name} (${u.role} · ${u.team})`, "m_" + u.id, false),
        )
        .join("") +
      "</fieldset>",
    async (f) => {
      const memberIds = peers
        .filter((u) => f["m_" + u.id] === "on")
        .map((u) => u.id);
      if (!memberIds.length)
        throw new Error("Select at least one team member.");
      await saved(
        "createConversation",
        {
          kind: "group",
          name: f.name.replace(/^#/, ""),
          description: f.description,
          memberIds,
        },
        "Team channel created.",
      );
      set({ teamTab: "messages" });
    },
    "Create channel",
  );
}

export function newAnnouncementDialog() {
  showDialog(
    "Post internal announcement",
    fields(
      inputField("Title", "title", "", "text", 'required maxlength="180"'),
      selectField(
        "Priority",
        "priority",
        [
          ["Normal", "Normal"],
          ["Important", "Important"],
          ["Urgent", "Urgent"],
        ],
        "Important",
      ),
      textField("Announcement details", "body", "", true),
      checkField("Pin to top of Announcements & Overview", "pinned", true, true),
    ),
    (f) =>
      saved(
        "createAnnouncement",
        {
          title: f.title,
          body: f.body,
          priority: f.priority,
          pinned: f.pinned === "on",
        },
        "Announcement published.",
      ),
    "Publish announcement",
  );
}

export function newRequestDialog() {
  showDialog(
    "Submit employee request",
    fields(
      selectField(
        "Request type",
        "kind",
        requestKinds.map((k) => [k, k]),
        "Leave",
      ),
      selectField(
        "Leave type (for Leave requests)",
        "leaveType",
        leaveTypes.map((l) => [l, l]),
        "Casual Leave",
        "Not applicable",
      ),
      inputField(
        "Subject",
        "subject",
        "",
        "text",
        'required maxlength="180" placeholder="e.g. Casual leave for family event"',
      ),
      inputField("Start date (optional)", "startDate", dayKey(), "date"),
      inputField("End date (optional)", "endDate", dayKey(), "date"),
      inputField(
        "Amount in ₹ (for Expense claims)",
        "amount",
        "",
        "number",
        'min="0" step="1"',
      ),
      textField("Request details & reason", "details", "", true),
    ),
    (f) => {
      if (!f.subject.trim() || !f.details.trim())
        throw new Error("Enter a subject and details for your request.");
      return saved(
        "createRequest",
        {
          kind: f.kind,
          leaveType: f.kind === "Leave" ? f.leaveType : "",
          subject: f.subject,
          details: f.details,
          startDate: f.startDate || "",
          endDate: f.endDate || "",
          amount: f.amount ? Number(f.amount) : 0,
        },
        "Request submitted for HR review.",
      );
    },
    "Submit request",
  );
}

export function csatDialog(ticketId) {
  const t = ticket(ticketId);
  if (!t) return;
  showDialog(
    `Record CSAT · ${t.code}`,
    `<p class="subtitle">${h(t.customerName)} · ${h(t.subject)}</p>` +
      selectField(
        "Customer satisfaction score",
        "score",
        [
          ["5", "5 — Very Satisfied"],
          ["4", "4 — Satisfied"],
          ["3", "3 — Neutral"],
          ["2", "2 — Dissatisfied"],
          ["1", "1 — Very Dissatisfied"],
        ],
        String(t.csatScore || 5),
      ) +
      textField("Customer feedback (optional)", "comment", t.csatComment || "", false),
    (f) =>
      saved(
        "recordCsat",
        { ticketId: t.id, score: Number(f.score), comment: f.comment },
        `CSAT recorded for ${t.code}.`,
      ),
    "Save CSAT",
  );
}
