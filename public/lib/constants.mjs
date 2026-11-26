
export const navGroups = [
  ["Workspace", ["Overview", "Tasks", "Follow-ups"]],
  ["Sales", ["Clients", "Lead Queue", "Land Deals"]],
  ["Property", ["Plot Inventory", "Rentals"]],
  ["Management", ["Team", "Targets", "Reports"]],
];

export const pages = navGroups.flatMap(([, items]) => items);

export const stages = [
  "New enquiry",
  "Contacted",
  "Qualified",
  "Visit scheduled",
  "Offer",
  "Lost",
];

export const pipelineSteps = [
  "New enquiry",
  "Contacted",
  "Qualified",
  "Visit scheduled",
  "Offer",
  "Won",
];

export const activityTypes = [
  "Call",
  "Follow-up",
  "WhatsApp",
  "Email",
  "Site visit",
  "Meeting",
  "Note",
];

export const navIcon = {
  Overview: "overview",
  Tasks: "log",
  "Follow-ups": "calendar",
  Clients: "clients",
  "Lead Queue": "queue",
  "Land Deals": "deal",
  "Plot Inventory": "plot",
  Rentals: "key",
  Team: "team",
  Targets: "target",
  Reports: "reports",
};

export const pageIntro = {
  Overview: "Today’s pipeline, due work and recent changes.",
  Clients: "Every enquiry you can work, with history and next steps.",
  "Lead Queue": "Shared enquiries waiting for an owner.",
  "Follow-ups": "Scheduled next actions, most urgent first.",
  Tasks: "Assigned work and maintenance by status.",
  "Land Deals": "Reservation requests, approvals and confirmed sales.",
  "Plot Inventory": "Plot pricing, availability and portal publishing.",
  Rentals: "Units, leases, rent collection and repairs.",
  Team: "People, roles and delegated permissions.",
  Targets: "Monthly activity goals against logged work.",
  Reports: "Conversion by source and the sales ledger.",
};

/* Rows revealed at a time in long lists that are not paged. */
export const PAGE_ROWS = 50;
export const PAGE_SIZE = 20;

