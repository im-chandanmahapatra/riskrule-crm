import { safe as h } from "./ui-model.mjs";
import { icon } from "./icons.mjs";

/* variant: true → primary, or a space-separated list such as "danger" / "primary danger" / "ghost". */
export function btn(text, action, id = "", variant = false, ico = "") {
  const cls = variant === true ? "primary" : variant || "secondary";
  return `<button type="button" class="btn ${h(cls)}" data-op="${action}" data-id="${h(id)}">${ico ? icon(ico, 16) : ""}${h(text)}</button>`;
}

export function opts(items, value = "", blank = "") {
  return (
    (blank ? `<option value="">${h(blank)}</option>` : "") +
    items
      .map(
        ([v, k]) =>
          `<option value="${h(v)}" ${String(v) === String(value) ? "selected" : ""}>${h(k)}</option>`,
      )
      .join("")
  );
}

export function empty(text, title = "", action = "", ico = "inbox") {
  return `<div class="empty"><span class="empty-icon">${icon(ico, 20)}</span>${title ? "<strong>" + h(title) + "</strong>" : ""}<span>${h(text)}</span>${action}</div>`;
}

/* A head is a label string, or { label, sort, dir } for a sortable column. */
const headLabel = (x) => (typeof x === "object" ? x.label : x);
const headCell = (x) =>
  typeof x === "object"
    ? `<th scope="col" aria-sort="${x.dir === "asc" ? "ascending" : x.dir === "desc" ? "descending" : "none"}"><button type="button" class="sort-btn" data-op="sort" data-id="${h(x.sort)}" data-dir="${h(x.dir || "")}">${h(x.label)}</button></th>`
    : `<th scope="col">${h(x)}</th>`;
export function table(heads, rows, none = "Nothing to show yet.") {
  const labelledRows = rows.map((markup) => {
    let column = 0;
    return markup.replace(
      /<td>/g,
      () => '<td data-label="' + h(headLabel(heads[column++] ?? "")) + '">',
    );
  });
  return rows.length
    ? `<div class="table-wrap"><table><thead><tr>${heads.map(headCell).join("")}</tr></thead><tbody>${labelledRows.join("")}</tbody></table></div>`
    : empty(none);
}

export function row(cells) {
  return "<tr>" + cells.map((v) => "<td>" + v + "</td>").join("") + "</tr>";
}

export function summaryStrip(items) {
  return (
    '<div class="summary-strip">' +
    items
      .map(
        ([label, value]) =>
          "<div><small>" +
          h(label) +
          "</small><strong>" +
          h(value) +
          "</strong></div>",
      )
      .join("") +
    "</div>"
  );
}

export function inputField(label, name, value = "", type = "text", attrs = "", hint = "") {
  return (
    "<label>" +
    h(label) +
    '<input type="' +
    h(type) +
    '" name="' +
    h(name) +
    '" value="' +
    h(value) +
    '" ' +
    attrs +
    ">" +
    (hint ? '<span class="hint">' + h(hint) + "</span>" : "") +
    "</label>"
  );
}

export function selectField(label, name, items, value = "", blank = "") {
  return (
    "<label>" +
    h(label) +
    '<select name="' +
    h(name) +
    '">' +
    opts(items, value, blank) +
    "</select></label>"
  );
}

export function textField(label, name, value = "", required = false) {
  return (
    "<label>" +
    h(label) +
    '<textarea name="' +
    h(name) +
    '" ' +
    (required ? "required" : "") +
    ' maxlength="4000">' +
    h(value) +
    "</textarea></label>"
  );
}

export function checkField(label, name, checked, toggle = false) {
  return (
    '<label class="check-field' +
    (toggle ? " switch" : "") +
    '"><span><input type="checkbox" name="' +
    h(name) +
    '" ' +
    (checked ? "checked" : "") +
    "> " +
    h(label) +
    "</span></label>"
  );
}


/* Placeholder shaped like the workspace (navigation, header, metric cards, a list), shown while
   the workspace loads. index.html carries the same markup so it paints before any script runs;
   test/architecture.test.mjs keeps the two identical. */
export function skeletonShell() {
  const bar = (cls = "") => `<span class="skeleton${cls ? " " + cls : ""}"></span>`;
  const nav = Array.from({ length: 7 }, () => bar("sk-nav-item")).join("");
  const metric = `<div class="panel sk-metric">${bar("short")}${bar("sk-number")}</div>`;
  const line = `<div class="skeleton-row">${bar("dot")}<div>${bar()}${bar("short")}</div></div>`;
  return (
    `<div class="shell skeleton-shell" aria-hidden="true">` +
    `<aside class="sidebar"><div class="brand"><img class="sk-brand-logo" src="/logo.png" alt="">${bar("sk-brand")}</div><div class="sk-nav">${nav}</div></aside>` +
    `<div class="workspace"><header class="topbar">${bar("sk-crumb")}${bar("sk-search")}</header>` +
    `<div class="content"><div class="sk-head">${bar("title")}${bar("short")}</div>` +
    `<div class="metrics">${metric.repeat(4)}</div>` +
    `<div class="panel sk-list">${line.repeat(6)}</div></div></div></div>` +
    `<p class="boot-note" role="status"><span class="spinner"></span>Slow connection. Still loading your workspace…</p>`
  );
}
