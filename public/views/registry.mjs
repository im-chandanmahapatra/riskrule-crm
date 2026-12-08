/* Consolidated Page Registry for Simplified RiskRule CRM Navigation.
   Maps every role's primary navigation routes and shell pages to clean view builders. */
import { data, isOwner } from "./registry-helpers.mjs";
import { showDialog, saved } from "../core/dialog.mjs";
import { badge, date } from "../lib/format.mjs";
import { btn, empty, inputField, row, selectField, table, textField } from "../lib/html.mjs";
import { operationsUI } from "./operations.mjs";
import { overview } from "./overview.mjs";
import { leadView } from "./leads.mjs";
import { deals, inventory } from "./deals.mjs";
import { team } from "./team.mjs";
import { reports } from "./reports.mjs";
import { supportWorkspaceView } from "./support.mjs";
import { customer360View } from "./customer360.mjs";
import { teamMessagesView, confidentialComplaintsPane } from "./messages.mjs";
import { askAiWorkspaceView, knowledgeBaseView } from "./assistant.mjs";
import { myWorkView, notificationsView, settingsView } from "./employee.mjs";
import {
  hrEmployeesView,
  hrOnboardingView,
  hrAttendanceView,
  hrLeaveRequestsView,
  hrPerformanceWorkloadView,
  hrDocumentsView,
  hrMilestonesView,
  hrReportsView,
  hrLeadManagementView,
} from "./hr.mjs";
import {
  ownerPeopleView,
  supportAnalyticsView,
  escalationsView,
  affiliatesView,
  auditExplorerView,
  systemSettingsView,
} from "./owner.mjs";
import { companyPlatformView } from "./company.mjs";
import { managerWorkloadView } from "./manager.mjs";
import {
  hrEmpTab,
  hrWorkTab,
  ownerAnalyticsTab,
  ownerSettingsTab,
  ownerTeamTab,
} from "../core/state.mjs";
import { safe as h } from "../lib/ui-model.mjs";

export const operations = operationsUI({
  workspace: () => data(),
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
});

function hrEmployeesWorkspace() {
  const tabs = `<div class="workspace-tabs" role="tablist" aria-label="Employees sections">${[
    ["directory", "Directory"],
    ["onboarding", "Onboarding"],
    ["attendance", "Attendance & Shifts"],
    ["documents", "Documents"],
    ["milestones", "Milestones"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="hrEmpTab" data-id="${id}" aria-selected="${hrEmpTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;
  const body =
    hrEmpTab === "onboarding"
      ? hrOnboardingView()
      : hrEmpTab === "attendance"
        ? hrAttendanceView()
        : hrEmpTab === "documents"
          ? hrDocumentsView()
          : hrEmpTab === "milestones"
            ? hrMilestonesView()
            : hrEmployeesView();
  return tabs + body;
}

function hrWorkWorkspace() {
  const tabs = `<div class="workspace-tabs" role="tablist" aria-label="Work and Requests sections">${[
    ["requests", "Requests & Leave"],
    ["workload", "Team Workload"],
    ["reports", "HR Reports"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="hrWorkTab" data-id="${id}" aria-selected="${hrWorkTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;
  const body =
    hrWorkTab === "workload"
      ? hrPerformanceWorkloadView()
      : hrWorkTab === "reports"
        ? hrReportsView()
        : hrLeaveRequestsView();
  return tabs + body;
}

function ownerAnalyticsWorkspace() {
  const tabs = `<div class="workspace-tabs" role="tablist" aria-label="Business Analytics sections">${[
    ["support", "Support & Operations"],
    ["revenue", "Revenue & Reports"],
    ["traders", "Traders & Leads"],
    ["customer360", "Customer 360°"],
    ["subscriptions", "Subscriptions"],
    ["plans", "Plans & Tiers"],
    ["billing", "Billing & Desks"],
    ["affiliates", "Affiliates"],
    ["company", "Company Platform"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="ownerAnalyticsTab" data-id="${id}" aria-selected="${ownerAnalyticsTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;
  const body =
    ownerAnalyticsTab === "revenue"
      ? reports()
      : ownerAnalyticsTab === "traders"
        ? leadView()
        : ownerAnalyticsTab === "customer360"
          ? customer360View()
          : ownerAnalyticsTab === "subscriptions"
          ? deals()
          : ownerAnalyticsTab === "plans"
            ? inventory()
            : ownerAnalyticsTab === "billing"
              ? operations.views["Billing & Desks"]()
              : ownerAnalyticsTab === "affiliates"
                ? affiliatesView()
                : ownerAnalyticsTab === "company"
                  ? companyPlatformView()
                  : supportAnalyticsView();
  return tabs + body;
}

function ownerTeamComplaintsWorkspace() {
  const escCount = (data()?.tickets || []).filter((t) => t.status === "Escalated").length;
  const tabs = `<div class="workspace-tabs" role="tablist" aria-label="Team and Complaints sections">${[
    ["messages", "Team Communication"],
    ["complaints", "Confidential Complaints"],
    ["escalations", `Escalations & Tickets (${escCount})`],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="ownerTeamTab" data-id="${id}" aria-selected="${ownerTeamTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;
  const body =
    ownerTeamTab === "complaints"
      ? confidentialComplaintsPane()
      : ownerTeamTab === "escalations"
        ? escalationsView()
        : teamMessagesView({ includeComplaints: false });
  return tabs + body;
}

function unifiedSettingsView() {
  if (!isOwner()) return settingsView();
  const tabs = `<div class="workspace-tabs" role="tablist" aria-label="Owner Settings sections">${[
    ["workspace", "Workspace & SLA"],
    ["roles", "Roles & Access"],
    ["kb", "Knowledge Base Admin"],
    ["audit", "Audit Log"],
    ["security", "My Profile & Preferences"],
    ["companion", "Customize Your Buddy"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="ownerSettingsTab" data-id="${id}" aria-selected="${ownerSettingsTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;
  const body =
    ownerSettingsTab === "roles"
      ? team()
      : ownerSettingsTab === "kb"
        ? knowledgeBaseView()
        : ownerSettingsTab === "audit"
          ? auditExplorerView()
          : ownerSettingsTab === "companion"
            ? `<div id="oreo-buddy-mount"></div>`
            : ownerSettingsTab === "security"
              ? settingsView()
              : systemSettingsView();
  return tabs + body;
}

export const views = {
  Dashboard: overview,
  Overview: overview,
  "Support & Customers": supportWorkspaceView,
  "My Work": myWorkView,
  Team: () => teamMessagesView({ includeComplaints: true }),
  "Ask AI": askAiWorkspaceView,
  Employees: hrEmployeesWorkspace,
  "Lead Management": hrLeadManagementView,
  "Work & Requests": hrWorkWorkspace,
  People: ownerPeopleView,
  "Team Workload": () =>
    managerWorkloadView({
      tasksView: operations.views.Tasks,
      targetsView: operations.views.Targets,
      billingView: operations.views["Billing & Desks"],
    }),
  "Business Analytics": ownerAnalyticsWorkspace,
  "Team & Complaints": ownerTeamComplaintsWorkspace,
  Notifications: notificationsView,
  Settings: unifiedSettingsView,
};
