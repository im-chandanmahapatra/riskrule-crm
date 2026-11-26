import { safe as h } from "../lib/ui-model.mjs";
import { command } from "./api.mjs";
import { dialog } from "./dom.mjs";
import { hooks } from "./hooks.mjs";
import { btn } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";
import { toCSV } from "../lib/ui-model.mjs";

let modalSubmit = null;
/* The submit callback of the dialog that is currently open (null when none). */
export const submitHandler = () => modalSubmit;
export function clearSubmit() {
  modalSubmit = null;
}

export function toast(message, kind = "success") {
  const node = document.getElementById("status");
  const title = { success: "Done", error: "Something went wrong", info: "Update" }[kind];
  node.innerHTML = `<div class="toast ${kind}" role="${kind === "error" ? "alert" : "status"}">${icon(kind === "success" ? "check" : kind === "error" ? "alert" : "info")}<div><strong>${title}</strong><p>${h(message)}</p></div><button type="button" class="icon-btn" data-op="dismissToast" aria-label="Dismiss">${icon("close")}</button></div>`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(
    () => node.replaceChildren(),
    kind === "error" ? 8000 : 4500,
  );
}

/* options: { confirm: "help" | "alert" } renders the centred confirmation layout. */
export function showDialog(title, fields, onSubmit = null, submitLabel = "Save", options = {}) {
  modalSubmit = onSubmit;
  dialog.className = options.confirm ? "confirm" : "";
  const danger = options.danger ? " danger" : "";
  dialog.innerHTML =
    '<form id="dialog-form" novalidate>' +
    (options.confirm
      ? '<span class="confirm-icon">' + icon(options.confirm) + "</span>"
      : "") +
    '<h2 id="dialog-title">' +
    h(title) +
    "</h2>" +
    fields +
    '<div class="form-error" role="alert"></div><footer>' +
    btn(onSubmit ? "Cancel" : "Close", "close") +
    (onSubmit
      ? '<button type="submit" class="btn primary' +
        danger +
        '">' +
        h(submitLabel) +
        "</button>"
      : "") +
    "</footer></form>";
  if (!dialog.open) dialog.showModal();
  dialog
    .querySelector("input:not([readonly]):not([type=hidden]), select, textarea")
    ?.focus();
}

export async function saved(action, payload, message) {
  await command(action, payload);
  dialog.close();
  await hooks.refresh();
  toast(message);
}

export function download(name, rows) {
  const blob = new Blob(["﻿" + toCSV(rows)], {
    type: "text/csv;charset=utf-8",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

