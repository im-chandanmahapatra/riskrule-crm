/* Single source of truth for UI state.
   Other modules import these as live bindings (always current) and change them only through set(). */
export let data = null; // latest server snapshot from /api/state
export let permission = null; // derived capability flags for the signed-in user
export let current = "Overview"; // active page
export let selected = ""; // selected client id
export let query = "";
export let stage = "";
export let assignee = "";
export let pageIndex = 0;
export let revealSelected = false; // jump the register to the page that holds `selected`
export let chartMode = "source";
export let sort = { key: "", dir: "asc" }; // client register ordering
export let shown = {}; // rows revealed per long list, by list name
export let setup = false; // true while showing first-run owner setup

export function set(patch) {
  if ("data" in patch) data = patch.data;
  if ("permission" in patch) permission = patch.permission;
  if ("current" in patch) current = patch.current;
  if ("selected" in patch) selected = patch.selected;
  if ("query" in patch) query = patch.query;
  if ("stage" in patch) stage = patch.stage;
  if ("assignee" in patch) assignee = patch.assignee;
  if ("pageIndex" in patch) pageIndex = patch.pageIndex;
  if ("revealSelected" in patch) revealSelected = patch.revealSelected;
  if ("chartMode" in patch) chartMode = patch.chartMode;
  if ("setup" in patch) setup = patch.setup;
  if ("sort" in patch) sort = patch.sort;
  if ("shown" in patch) shown = patch.shown;
}
