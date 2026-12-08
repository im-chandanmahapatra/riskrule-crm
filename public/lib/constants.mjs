/* Simplified, role-focused primary navigation & shared domain constants.
   Profile, Settings, Notifications, and Personal Quick Notes are accessible from the workspace shell. */

export const employeeNavGroups = [
  ["Workspace", ["Dashboard", "Support & Customers", "My Work", "Team", "Ask AI"]],
];

export const hrNavGroups = [
  ["HR Operations", ["Dashboard", "Employees", "Lead Management", "Work & Requests", "Team", "Ask AI"]],
];

export const ownerNavGroups = [
  ["Executive", ["Overview", "People", "Business Analytics", "Team & Complaints", "Settings"]],
];

export const navGroups = [
  ["Manager Workspace", ["Overview", "Support & Customers", "Team Workload", "Team", "Settings"]],
];

export const employeePages = [
  ...employeeNavGroups.flatMap(([, items]) => items),
  "Notifications",
  "Settings",
];

export const hrPages = [
  ...hrNavGroups.flatMap(([, items]) => items),
  "Notifications",
  "Settings",
];

export const ownerPages = [
  ...ownerNavGroups.flatMap(([, items]) => items),
  "Notifications",
];

export const pages = [
  ...navGroups.flatMap(([, items]) => items),
  "Notifications",
];

export const stages = [
  "New enquiry",
  "Contacted",
  "Qualified",
  "Demo scheduled",
  "Proposal",
  "Lost",
];

export const pipelineSteps = [
  "New enquiry",
  "Contacted",
  "Qualified",
  "Demo scheduled",
  "Proposal",
  "Won",
];

export const activityTypes = [
  "Call",
  "Follow-up",
  "WhatsApp",
  "Email",
  "Product demo",
  "Onboarding",
  "Note",
];

export const ticketCategories = [
  "Broker Synchronization",
  "Product Onboarding",
  "Account Support",
  "Billing & Subscriptions",
  "Order & Trade Import",
  "Risk Rules & Alerts",
  "Lunar AI & Flow",
  "General Support",
];

export const ticketPriorities = ["Low", "Medium", "High", "Urgent"];

export const ticketStatuses = [
  "Open",
  "Assigned",
  "In Progress",
  "Waiting on Customer",
  "Escalated",
  "Resolved",
  "Closed",
];

export const ticketLifecycleSteps = [
  "Open",
  "Assigned",
  "In Progress",
  "Waiting on Customer",
  "Resolved",
  "Closed",
];

export const ticketStatusDisplay = {
  Open: "New",
  Assigned: "Assigned",
  "In Progress": "In Progress",
  "Waiting on Customer": "Waiting for Customer",
  Escalated: "Escalated",
  Resolved: "Resolved",
  Closed: "Closed",
};

export const ticketChannels = [
  "In-App Support",
  "Email",
  "WhatsApp",
  "Phone",
];

export const availabilityStatuses = ["Available", "Busy", "In Call", "Away"];

export const requestKinds = [
  "Leave",
  "Shift Swap",
  "Expense",
  "IT & Access",
  "HR Inquiry",
];

export const leaveTypes = ["Casual Leave", "Sick Leave", "Earned Leave"];

export const navIcon = {
  Dashboard: "overview",
  Overview: "overview",
  "Support & Customers": "ticket",
  "My Work": "briefcase",
  Team: "chat",
  "Ask AI": "sparkle",
  Employees: "team",
  "Lead Management": "queue",
  "Work & Requests": "clipboard",
  People: "team",
  "Team Workload": "briefcase",
  "Business Analytics": "performance",
  "Team & Complaints": "chat",
  Notifications: "bell",
  Settings: "settings",
};

export const pageIntro = {
  Dashboard: "Today’s assigned workload, urgent support issues, and daily completion progress.",
  Overview: "Company operational health, employee capacity, leads, and customer issue resolution.",
  "Support & Customers": "Customer support ticket queue, permanent Customer ID directory, and Customer 360° timelines.",
  "My Work": "Assigned sales leads, scheduled follow-ups, daily tasks, requests, and personal performance.",
  Team: "Direct messages across teammates, HR, and Owner, team channels, announcements, and confidential reporting.",
  "Ask AI": "Ask RiskRule internal assistant and verified company Knowledge Base playbooks.",
  Employees: "Employee directory, profiles, onboarding checklists, attendance logs, documents, and milestones.",
  "Lead Management": "Incoming lead intake, manual & bulk lead allocation, workload visibility, and future AI assignment rules.",
  "Work & Requests": "Employee leave & operational request approvals, team workload overview, leave balances, and HR reports.",
  People: "Authorized employee & HR performance profiles, recorded working hours, and operational oversight.",
  "Team Workload": "Distribute team tasks, track monthly targets, supervise assigned traders, and review approvals.",
  "Business Analytics": "Support analytics, confirmed revenue, trader pipeline, subscriptions, managed desks, and affiliates.",
  "Team & Complaints": "Unified team communication, confidential employee complaints, and escalated support issues.",
  Notifications: "Support ticket alerts, unread team messages, task deadlines, and announcements.",
  Settings: "Workspace configuration, profile & My Notes, roles & access, audit trail, and security.",
};

/* Rows revealed at a time in long lists that are not paged. */
export const PAGE_ROWS = 50;
export const PAGE_SIZE = 20;
