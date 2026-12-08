/* Single source of truth for UI state.
   Other modules import these as live bindings (always current) and change them only through set(). */
const readSidebarPref = () => {
  try {
    return localStorage.getItem("riskrule_sidebar_collapsed") === "1";
  } catch {
    return false;
  }
};

export let data = null; // latest server snapshot from /api/state
export let permission = null; // derived capability flags for the signed-in user
export let current = "Dashboard"; // active primary page
export let selected = ""; // selected customer/lead id
export let selectedHistoryTicket = ""; // inline historical ticket preview inside Customer 360
export let query = "";
export let stage = "";
export let assignee = "";
export let pageIndex = 0;
export let revealSelected = false;
export let chartMode = "source";
export let sort = { key: "", dir: "asc" };
export let shown = {};
export let setup = false;
export let entryScreen = "login"; // login

// Sidebar & Shell Notes Drawer
export let sidebarCollapsed = readSidebarPref();
export let notesOpen = false;
export let notesTab = "active"; // active | trash
export let notesQuery = "";
export let selectedNoteId = "";

// Consolidated Workspace Tabs
export let supportTab = "tickets"; // tickets | customers | customer360
export let myWorkTab = "leads"; // leads | followups | tasks | requests | performance
export let askAiTab = "ask"; // ask | kb
export let hrEmpTab = "directory"; // directory | onboarding | attendance | documents | milestones
export let hrLeadTab = "queue"; // queue | unassigned | assigned | allocate | ai_rules
export let hrWorkTab = "requests"; // requests | workload | balances | reports
export let ownerAnalyticsTab = "support"; // support | revenue | traders | subscriptions | billing | affiliates
export let ownerTeamTab = "messages"; // messages | complaints | escalations
export let ownerSettingsTab = "workspace"; // workspace | roles | kb | audit | security
export let managerWorkTab = "tasks"; // tasks | traders | targets | subscriptions | billing | reports
export let settingsTab = "profile"; // profile | availability | appearance | notifications | notes | security | shortcuts

// Owner People & Performance Detail state
export let selectedPersonId = "";
export let personRange = "7d"; // today | yesterday | 7d | 30d | custom
export let personFrom = "";
export let personTo = "";

// HR Bulk Lead Allocation selection
export let bulkLeadIds = [];
export let leadSearch = "";
export let leadStageFilter = "";

// Support Ticket & Team Communication state
export let selectedTicket = "";
export let ticketQuery = "";
export let ticketStatus = "";
export let ticketPriority = "";
export let ticketCategory = "";
export let ticketScope = "all"; // all | mine | unassigned | high | resolved
export let ticketNoteMode = "reply"; // reply | internal_note
export let ticketDraft = "";
export let selectedConversation = "";
export let teamTab = "messages"; // messages | directory | announcements | complaints
export let teamSearch = "";
export let kbQuery = "";
export let kbCategory = "";
export let selectedArticle = "";
export let assistantTicketId = "";
export let notificationFilter = "All";
export let taskPriorityFilter = "";
export let requestFilter = "All";
export let perfPeriod = "all";
export let auditQuery = "";
export let companyTab = "overview"; // overview | users | orgs | affiliates | brokers | settings
export let companyState = { loading: false, error: "", overview: null, users: null, orgs: null, affiliates: null, brokers: null, settings: null };

export function set(patch) {
  if ("data" in patch) data = patch.data;
  if ("permission" in patch) permission = patch.permission;
  if ("current" in patch) current = patch.current;
  if ("selected" in patch) selected = patch.selected;
  if ("selectedHistoryTicket" in patch) selectedHistoryTicket = patch.selectedHistoryTicket;
  if ("query" in patch) query = patch.query;
  if ("stage" in patch) stage = patch.stage;
  if ("assignee" in patch) assignee = patch.assignee;
  if ("pageIndex" in patch) pageIndex = patch.pageIndex;
  if ("revealSelected" in patch) revealSelected = patch.revealSelected;
  if ("chartMode" in patch) chartMode = patch.chartMode;
  if ("setup" in patch) setup = patch.setup;
  if ("demoMode" in patch) demoMode = Boolean(patch.demoMode);
  if ("entryScreen" in patch) entryScreen = patch.entryScreen;
  if ("sort" in patch) sort = patch.sort;
  if ("shown" in patch) shown = patch.shown;
  if ("sidebarCollapsed" in patch) {
    sidebarCollapsed = Boolean(patch.sidebarCollapsed);
    try {
      localStorage.setItem("riskrule_sidebar_collapsed", sidebarCollapsed ? "1" : "0");
    } catch {}
  }
  if ("notesOpen" in patch) notesOpen = Boolean(patch.notesOpen);
  if ("notesTab" in patch) notesTab = patch.notesTab;
  if ("notesQuery" in patch) notesQuery = patch.notesQuery;
  if ("selectedNoteId" in patch) selectedNoteId = patch.selectedNoteId;
  if ("supportTab" in patch) supportTab = patch.supportTab;
  if ("myWorkTab" in patch) myWorkTab = patch.myWorkTab;
  if ("askAiTab" in patch) askAiTab = patch.askAiTab;
  if ("hrEmpTab" in patch) hrEmpTab = patch.hrEmpTab;
  if ("hrLeadTab" in patch) hrLeadTab = patch.hrLeadTab;
  if ("hrWorkTab" in patch) hrWorkTab = patch.hrWorkTab;
  if ("ownerAnalyticsTab" in patch) ownerAnalyticsTab = patch.ownerAnalyticsTab;
  if ("ownerTeamTab" in patch) ownerTeamTab = patch.ownerTeamTab;
  if ("ownerSettingsTab" in patch) ownerSettingsTab = patch.ownerSettingsTab;
  if ("managerWorkTab" in patch) managerWorkTab = patch.managerWorkTab;
  if ("settingsTab" in patch) settingsTab = patch.settingsTab;
  if ("selectedPersonId" in patch) selectedPersonId = patch.selectedPersonId;
  if ("personRange" in patch) personRange = patch.personRange;
  if ("personFrom" in patch) personFrom = patch.personFrom;
  if ("personTo" in patch) personTo = patch.personTo;
  if ("bulkLeadIds" in patch) bulkLeadIds = Array.isArray(patch.bulkLeadIds) ? patch.bulkLeadIds : [];
  if ("leadSearch" in patch) leadSearch = patch.leadSearch;
  if ("leadStageFilter" in patch) leadStageFilter = patch.leadStageFilter;
  if ("selectedTicket" in patch) selectedTicket = patch.selectedTicket;
  if ("ticketQuery" in patch) ticketQuery = patch.ticketQuery;
  if ("ticketStatus" in patch) ticketStatus = patch.ticketStatus;
  if ("ticketPriority" in patch) ticketPriority = patch.ticketPriority;
  if ("ticketCategory" in patch) ticketCategory = patch.ticketCategory;
  if ("ticketScope" in patch) ticketScope = patch.ticketScope;
  if ("ticketNoteMode" in patch) ticketNoteMode = patch.ticketNoteMode;
  if ("ticketDraft" in patch) ticketDraft = patch.ticketDraft;
  if ("selectedConversation" in patch) selectedConversation = patch.selectedConversation;
  if ("teamTab" in patch) teamTab = patch.teamTab;
  if ("teamSearch" in patch) teamSearch = patch.teamSearch;
  if ("kbQuery" in patch) kbQuery = patch.kbQuery;
  if ("kbCategory" in patch) kbCategory = patch.kbCategory;
  if ("selectedArticle" in patch) selectedArticle = patch.selectedArticle;
  if ("assistantTicketId" in patch) assistantTicketId = patch.assistantTicketId;
  if ("notificationFilter" in patch) notificationFilter = patch.notificationFilter;
  if ("taskPriorityFilter" in patch) taskPriorityFilter = patch.taskPriorityFilter;
  if ("requestFilter" in patch) requestFilter = patch.requestFilter;
  if ("perfPeriod" in patch) perfPeriod = patch.perfPeriod;
  if ("auditQuery" in patch) auditQuery = patch.auditQuery;
  if ("companyTab" in patch) companyTab = patch.companyTab;
  if ("companyState" in patch) companyState = { ...companyState, ...(patch.companyState || {}) };
}
