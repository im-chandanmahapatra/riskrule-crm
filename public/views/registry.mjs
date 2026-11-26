/* Page registry. To add a page: write a view that returns an HTML string, register it here,
   add it to navGroups in lib/constants.mjs, and add its access rule to accessiblePages(). */
import { data } from "../core/state.mjs";
import { showDialog, saved } from "../core/dialog.mjs";
import { badge, date } from "../lib/format.mjs";
import { btn, empty, inputField, row, selectField, table, textField } from "../lib/html.mjs";
import { operationsUI } from "./operations.mjs";
import { overview } from "./overview.mjs";
import { leadView, followups } from "./leads.mjs";
import { deals, inventory } from "./deals.mjs";
import { team } from "./team.mjs";
import { reports } from "./reports.mjs";

/* Tasks, Targets and Rentals live in their own module and receive their dependencies explicitly. */
export const operations = operationsUI({
  workspace: () => data,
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

export const views = {
  ...operations.views,
  Overview: overview,
  Clients: leadView,
  "Lead Queue": leadView,
  "Follow-ups": followups,
  "Land Deals": deals,
  "Plot Inventory": inventory,
  Team: team,
  Reports: reports,
};
