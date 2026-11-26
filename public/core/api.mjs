
/* Thin fetch wrapper. Errors carry the HTTP status so callers can react to 401/409. */
let stateTag = "";
/* Forget the cached snapshot tag, e.g. after signing in or out. */
export const forgetState = () => {
  stateTag = "";
};

/* `conditional` sends If-None-Match so an unchanged /api/state costs a tiny 304
   (resolved as null) instead of a full download. */
export async function api(path, body, { conditional = false } = {}) {
  const response = await fetch(
    "/api/" + path,
    body === undefined
      ? {
          cache: "no-store",
          headers: conditional && stateTag ? { "If-None-Match": stateTag } : {},
        }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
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
    throw e;
  }
  if (path === "state") stateTag = response.headers.get("etag") || "";
  return result;
}

export function command(action, fields) {
  return api("action", { action, ...fields });
}
