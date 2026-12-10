/* Thin fetch wrapper. Errors carry the HTTP status so callers can react to 401/409. */
import { hooks } from "./hooks.mjs";

let stateTag = "";
/* Forget the cached snapshot tag, e.g. after signing in or out. */
export const forgetState = () => {
  stateTag = "";
};
export const setStateTag = (tag) => {
  stateTag = tag || "";
};

/* Reads give up after this long so a stalled connection ends in a clear message
   instead of a page that never finishes. Writes are never cut short, because a
   write that reached the server must not look as if it failed. */
const READ_TIMEOUT_MS = 25000;

const offline = () => {
  const e = new Error(
    navigator.onLine === false
      ? "You are offline. Reconnect and try again."
      : "The server is taking too long to respond. Check your connection and try again.",
  );
  e.status = 0;
  return e;
};

function request(path, body, conditional) {
  if (body !== undefined)
    return fetch("/api/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
  return fetch("/api/" + path, {
    cache: "no-store",
    signal: controller.signal,
    headers: conditional && stateTag ? { "If-None-Match": stateTag } : {},
  }).finally(() => clearTimeout(timer));
}

/* `conditional` sends If-None-Match so an unchanged /api/state costs a tiny 304
   (resolved as null) instead of a full download. Conditional polls run quietly;
   everything else drives the loading indicator.
   `early` is a response promise that was started before the app loaded (core/boot.mjs). */
export async function api(path, body, { conditional = false, early = null } = {}) {
  const quiet = conditional;
  if (!quiet) hooks.loading(+1);
  try {
    let response;
    try {
      response = await (early || request(path, body, conditional));
    } catch {
      throw offline();
    }
    if (response.status === 304) return null;
    let result = {};
    try {
      result = await response.json();
    } catch {
      /* Non-JSON responses fall through to the generic message. */
    }
    if (!response.ok) {
      const e = new Error(
        result.error || result.message || "Request failed. Please try again.",
      );
      e.status = response.status;
      if (result.totpRequired) e.totpRequired = true;
      throw e;
    }
    if (path === "state") stateTag = response.headers.get("etag") || "";
    return result;
  } finally {
    if (!quiet) hooks.loading(-1);
  }
}

export async function apiRequest(path, { method = "GET", body = undefined } = {}) {
  hooks.loading(+1);
  try {
    const controller = new AbortController();
    const timer = method === "GET" ? setTimeout(() => controller.abort(), READ_TIMEOUT_MS) : null;
    let response;
    try {
      response = await fetch("/api/" + path, {
        method,
        cache: "no-store",
        credentials: "same-origin",
        signal: method === "GET" ? controller.signal : undefined,
        headers: body !== undefined ? { "Content-Type": "application/json" } : {},
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw offline();
    } finally {
      if (timer) clearTimeout(timer);
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const e = new Error(result.error || result.message || "Request failed. Please try again.");
      e.status = response.status;
      throw e;
    }
    return result;
  } finally {
    hooks.loading(-1);
  }
}

export async function command(action, fields) {
  const result=await api("action", { action, ...fields });
  if(action==='taskStatus'&&result.taskCompleted===true)window.dispatchEvent(new CustomEvent('crm:task-completed',{detail:{id:fields.id}}));
  return result;
}

export function uploadAttachment(ownerKind, ownerId, file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.onload = async () => {
      try {
        const result = await api("attachments", {
          ownerKind,
          ownerId,
          filename: file.name,
          mimeType: file.type || "application/octet-stream",
          base64: String(reader.result || ""),
        });
        resolve(result);
      } catch (error) {
        reject(error);
      }
    };
    reader.readAsDataURL(file);
  });
}
