/* Maps a data-op name on a button to the dialog it opens. Each dialog module is
   lazy-loaded on first use so initial page boot only parses core shell & views. */
import { operations } from "../views/registry.mjs";

const loaders = new Map();
function lazy(spec, exportName) {
  return async (...args) => {
    let p = loaders.get(spec);
    if (!p) {
      p = import(spec);
      loaders.set(spec, p);
    }
    const mod = await p;
    return mod[exportName](...args);
  };
}

const editContact = lazy("./clients.mjs", "editContactDialog");
const newTicket = lazy("./support.mjs", "newTicketDialog");
const kbArticle = lazy("./owner.mjs", "kbArticleDialog");

export const dialogActions = {
  ...operations.actions,
  create: lazy("./clients.mjs", "createDialog"),
  activity: lazy("./clients.mjs", "activityDialog"),
  assign: lazy("./clients.mjs", "assignmentDialog"),
  history: lazy("./clients.mjs", "historyDialog"),
  editContact,
  edit: editContact,
  reserve: lazy("./deals.mjs", "reserveDialog"),
  reservation: lazy("./deals.mjs", "reservationDialog"),
  plot: lazy("./deals.mjs", "plotDialog"),
  publish: lazy("./deals.mjs", "publishDialog"),
  staff: lazy("./team.mjs", "staffDialog"),
  account: lazy("./team.mjs", "accountDialog"),
  setupTotpDialog: lazy("./team.mjs", "setupTotpDialog"),
  disableTotpDialog: lazy("./team.mjs", "disableTotpDialog"),
  import: lazy("./import.mjs", "importDialog"),
  newTicket: () => newTicket(""),
  newTicketForCustomer: (leadId) => newTicket(leadId),
  newTicketForLead: (leadId) => newTicket(leadId),
  assignTicket: lazy("./support.mjs", "assignTicketDialog"),
  editTicket: lazy("./support.mjs", "editTicketDialog"),
  resolveTicket: lazy("./support.mjs", "resolveTicketDialog"),
  escalateTicket: lazy("./support.mjs", "escalateTicketDialog"),
  taskForTicket: lazy("./support.mjs", "taskForTicketDialog"),
  newDirectMessage: lazy("./support.mjs", "newDirectMessageDialog"),
  newGroupChannel: lazy("./support.mjs", "newGroupChannelDialog"),
  newAnnouncement: lazy("./support.mjs", "newAnnouncementDialog"),
  newRequest: lazy("./support.mjs", "newRequestDialog"),
  csatTicket: lazy("./support.mjs", "csatDialog"),
  editEmployeeProfile: lazy("./hr.mjs", "editEmployeeProfileDialog"),
  reviewRequest: lazy("./hr.mjs", "reviewRequestDialog"),
  adjustLeave: lazy("./hr.mjs", "adjustLeaveDialog"),
  markAttendance: lazy("./hr.mjs", "markAttendanceDialog"),
  seedChecklistDialog: lazy("./hr.mjs", "seedChecklistDialog"),
  newOnboardingItem: lazy("./hr.mjs", "newOnboardingItemDialog"),
  newHrDocument: lazy("./hr.mjs", "newHrDocumentDialog"),
  newRecognition: lazy("./hr.mjs", "newRecognitionDialog"),
  offboardEmployee: lazy("./hr.mjs", "offboardEmployeeDialog"),
  newKbArticle: () => kbArticle(""),
  editKbArticle: kbArticle,
  saveAffiliateDialog: lazy("./owner.mjs", "saveAffiliateDialog"),
  recordPayoutDialog: lazy("./owner.mjs", "recordPayoutDialog"),
  mergeLead: lazy("./owner.mjs", "mergeLeadDialog"),
  erasePii: lazy("./owner.mjs", "erasePiiDialog"),
  companyOrgQuotaDialog: lazy("./owner.mjs", "companyOrgQuotaDialog"),
  companyDirectPayoutDialog: lazy("./owner.mjs", "companyDirectPayoutDialog"),
};
