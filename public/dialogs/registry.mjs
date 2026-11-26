/* Maps a data-op name on a button to the dialog it opens. Each entry receives the button's data-id. */
import { operations } from "../views/registry.mjs";
import {
  createDialog,
  activityDialog,
  assignmentDialog,
  historyDialog,
  editContactDialog,
} from "./clients.mjs";
import { reserveDialog, reservationDialog, plotDialog, publishDialog } from "./deals.mjs";
import { staffDialog, accountDialog } from "./team.mjs";
import { importDialog } from "./import.mjs";

export const dialogActions = {
  ...operations.actions,
  create: createDialog,
  activity: activityDialog,
  assign: assignmentDialog,
  history: historyDialog,
  editContact: editContactDialog,
  reserve: reserveDialog,
  reservation: reservationDialog,
  plot: plotDialog,
  publish: publishDialog,
  staff: staffDialog,
  account: accountDialog,
  import: importDialog,
};
