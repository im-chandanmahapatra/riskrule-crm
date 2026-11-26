import { safe as h } from "../lib/ui-model.mjs";
import { person } from "../core/state-selectors.mjs";
import { pageIndex, shown } from "../core/state.mjs";
import { PAGE_SIZE, PAGE_ROWS } from "../lib/constants.mjs";
import { btn } from "../lib/html.mjs";
import { initials } from "../lib/format.mjs";
import { icon } from "../lib/icons.mjs";

export function personCell(id, fallback = "Unassigned") {
  const u = person(id);
  if (!u) return '<span class="muted">' + h(fallback) + "</span>";
  return `<span class="cell-person"><span class="initial-chip tone-${[...u.id].reduce((s, c) => s + c.charCodeAt(0), 0) % 6}">${h(initials(u.name))}</span>${h(u.name)}</span>`;
}

export function pager(total) {
  const count = Math.ceil(total / PAGE_SIZE);
  if (count <= 1) return "";
  const numbers = [];
  for (let i = 0; i < count; i++)
    if (i === 0 || i === count - 1 || Math.abs(i - pageIndex) <= 1)
      numbers.push(i);
    else if (numbers.at(-1) !== "…") numbers.push("…");
  return `<nav class="pagination" aria-label="Pages"><button type="button" class="step" data-op="pageTo" data-id="${pageIndex - 1}" ${pageIndex === 0 ? "disabled" : ""}>Previous</button>${numbers
    .map((n) =>
      n === "…"
        ? '<span class="muted">…</span>'
        : `<button type="button" data-op="pageTo" data-id="${n}" ${n === pageIndex ? 'aria-current="page"' : ""}>${n + 1}</button>`,
    )
    .join(
      "",
    )}<button type="button" class="step" data-op="pageTo" data-id="${pageIndex + 1}" ${pageIndex >= count - 1 ? "disabled" : ""}>Next</button></nav>`;
}

export function routeLink(page, label) {
  return (
    '<a class="text-link" href="#' +
    encodeURIComponent(page) +
    '">' +
    h(label) +
    " " +
    icon("arrow") +
    "</a>"
  );
}

/* Long lists render a window of rows so the page stays light however large the workspace grows.
   visibleRows() is how many are shown now; showMore() renders the footer and button that reveal more. */
export const visibleRows = (key, size = PAGE_ROWS) => shown[key] ?? size;
export function showMore(key, total, size = PAGE_ROWS) {
  const open = visibleRows(key, size);
  if (total <= open) return "";
  return `<div class="table-footer"><span>Showing ${open} of ${total}</span>${btn("Show " + Math.min(size, total - open) + " more", "showMore", key + "|" + size)}</div>`;
}
