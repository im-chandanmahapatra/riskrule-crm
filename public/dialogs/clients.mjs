import { safe as h } from "../lib/ui-model.mjs";
import { saved, showDialog, toast } from "../core/dialog.mjs";
import { command } from "../core/api.mjs";
import { dialog } from "../core/dom.mjs";
import { hooks } from "../core/hooks.mjs";
import { icon } from "../lib/icons.mjs";
import { lead, person, plotOptions } from "../core/state-selectors.mjs";
import { data, permission } from "../core/state.mjs";
import { activityTypes, stages } from "../lib/constants.mjs";
import { moment } from "../lib/format.mjs";
import { btn, checkField, empty, inputField, row, selectField, table, textField } from "../lib/html.mjs";
import { dayKey } from "../lib/ui-model.mjs";

export function createDialog() {
  const fields =
    inputField("Trader name", "name", "", "text", 'required maxlength="150"') +
    inputField(
      "Phone",
      "phone",
      "",
      "tel",
      'maxlength="60"',
      "Include the country code, e.g. +91…",
    ) +
    inputField("Email", "email", "", "email") +
    selectField(
      "Source",
      "source",
      ["riskrule.in", "Referral (/r/)", "WhatsApp", "Prop Desk", "Webinar", "Direct", "Other"].map(
        (x) => [x, x],
      ),
    ) +
    selectField(
      "Plan interest",
      "plotId",
      plotOptions(),
      "",
      "General enquiry",
    ) +
    inputField("Next action", "nextAction", "First contact", "text", 'maxlength="250"') +
    inputField("Follow-up date", "due", dayKey(), "date") +
    textField("Trading profile & broker", "interest") +
    (permission.owner
      ? checkField("Keep private until assigned", "private", false, true)
      : "");
  showDialog(
    "Add trader",
    '<div class="form-grid">' + fields + "</div>",
    async (f, form) => {
      if (!f.name.trim()) throw new Error("Enter the trader’s name.");
      if (!f.email.trim() && !f.phone.trim())
        throw new Error("Enter a phone number or email address.");
      const { confirmDuplicate, ...rest } = f;
      const result = await command("createLead", {
        ...rest,
        private: f.private === "on",
        confirmDuplicate: confirmDuplicate === "1",
      });
      if (result.duplicates) {
        showMatches(form, result.duplicates);
        return;
      }
      dialog.close();
      await hooks.refresh();
      toast("Trader added.");
    },
    "Add trader",
  );
}

/* Shows existing records with the same phone or email inside the Add trader form.
   Saving again adds the trader anyway; editing the phone or email clears the warning. */
function showMatches(form, matches) {
  const shown = matches.filter((m) => m.visible);
  const hidden = matches.length - shown.length;
  const items =
    shown
      .map(
        (m) =>
          `<li><div><strong>${h(m.name)}</strong><small>${h(m.stage)} · ${h(m.assignee)}</small></div>${btn("Open trader", "open", m.id, "ghost")}</li>`,
      )
      .join("") +
    (hidden
      ? `<li><div><small>${hidden === 1 ? "1 matching trader is" : hidden + " matching traders are"} handled by another team. Check with your manager before adding.</small></div></li>`
      : "");
  form.querySelector(".match-note")?.remove();
  form
    .querySelector(".form-error")
    .insertAdjacentHTML(
      "beforebegin",
      `<div class="match-note" role="status">${icon("alert")}<div><strong>This trader may already exist</strong><p>The same phone number or email is on ${matches.length === 1 ? "this record" : "these records"}. Open it to continue the conversation, or add a new trader anyway.</p><ul>${items}</ul><input type="hidden" name="confirmDuplicate" value="1"></div></div>`,
    );
  form.querySelector(".match-note").scrollIntoView({ block: "nearest" });
  const submit = form.querySelector('[type="submit"]');
  submit.textContent = "Add anyway";
  const reset = (event) => {
    if (!["phone", "email"].includes(event.target.name)) return;
    form.querySelector(".match-note")?.remove();
    submit.textContent = "Add trader";
    form.removeEventListener("input", reset);
  };
  form.addEventListener("input", reset);
}

export function activityDialog(id) {
  const l = lead(id);
  const fields =
    selectField(
      "Activity",
      "type",
      activityTypes.map((x) => [x, x]),
    ) +
    selectField(
      "Stage",
      "stage",
      [...new Set([...stages, l.stage])].map((x) => [x, x]),
      l.stage,
    ) +
    selectField(
      "Plan interest",
      "plotId",
      plotOptions(),
      l.plotId,
      "General enquiry",
    ) +
    inputField("Next action", "nextAction", l.nextAction, "text", 'maxlength="250"') +
    inputField("Due date", "due", (l.due || "").slice(0, 10), "date") +
    textField("Notes", "note", "", true);
  showDialog(
    "Log activity",
    '<p class="subtitle">' +
      h(l.name) +
      " · " +
      h(l.stage) +
      '</p><div class="form-grid">' +
      fields +
      "</div>",
    (f) => {
      if (!f.note.trim()) throw new Error("Add a short note about this activity.");
      if (["Proposal", "Demo scheduled"].includes(f.stage) && !f.plotId)
        throw new Error("Select a plan for scheduled demos and proposals.");
      return saved(
        "activity",
        { ...f, leadId: id, version: l.version },
        "Activity recorded.",
      );
    },
    "Log activity",
  );
}

export function assignmentDialog(id) {
  const l = lead(id),
    employees = data.users.filter((u) => u.active && u.role === "Employee");
  if (!employees.length) {
    showDialog(
      "Assign lead",
      empty(
        "Add an active employee in Team to assign this lead.",
        "No employees yet",
        permission.staff ? '<a class="btn primary" href="#Team">Open Team</a>' : "",
      ),
    );
    return;
  }
  showDialog(
    "Assign " + l.name,
    selectField(
      "Assign to",
      "assigneeId",
      employees.map((u) => [u.id, u.name + " · " + u.team]),
      l.assigneeId,
    ),
    (f) =>
      saved(
        "assign",
        { ...f, leadId: id, version: l.version },
        l.name + " assigned.",
      ),
    "Assign lead",
  );
}

export function historyDialog(id) {
  const l = lead(id);
  const details = [l.interest, l.message]
    .filter(Boolean)
    .map((s) => "<p>" + h(s) + "</p>")
    .join("");
  const events = data.activities
    .filter((a) => a.leadId === id)
    .slice()
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const changes = (data.assignments || []).filter((a) => a.leadId === id);
  const assignments = changes.length
    ? "<h3>Assignments</h3>" +
      table(
        ["Changed by", "From", "To", "When"],
        changes.map((a) =>
          row([
            h(a.actorName),
            h(a.previousName),
            h(a.recipientName),
            h(moment(a.at)),
          ]),
        ),
      )
    : "";
  showDialog(
    l.name + " · History",
    details +
      "<h3>Activity</h3>" +
      table(
        ["Activity", "By", "Note", "When"],
        events.map((a) =>
          row([
            h(a.type),
            h(person(a.actorId)?.name || "Team member"),
            h(a.note),
            h(moment(a.at)),
          ]),
        ),
        "No activity recorded yet.",
      ) +
      assignments,
  );
}

export function editContactDialog(id) {
  const l = lead(id);
  showDialog(
    "Edit trader",
    '<div class="form-grid">' +
      inputField("Trader name", "name", l.name, "text", 'required maxlength="150"') +
      inputField("Phone with country code", "phone", l.phone, "tel", 'maxlength="60"') +
      inputField("Email", "email", l.email, "email") +
      textField("Trading profile & broker", "interest", l.interest) +
      "</div>",
    (f) => {
      if (!f.name.trim()) throw new Error("Enter the trader’s name.");
      if (!f.email.trim() && !f.phone.trim())
        throw new Error("Enter a phone number or email address.");
      return saved(
        "editContact",
        { ...f, leadId: id, version: l.version },
        "Trader contact updated.",
      );
    },
  );
}
