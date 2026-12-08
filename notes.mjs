import { randomUUID } from "node:crypto";
import { now, fail, str, required } from "./validation.mjs";

const COMPLAINT_SCOPES = ["Owner & HR", "Owner Only", "HR Only"];
const COMPLAINT_STATUSES = ["Submitted", "Under Review", "Action Taken", "Closed"];

/* ==================== 1. AUTHOR-PRIVATE PERSONAL NOTES ==================== */

export async function listPersonalNotes(q, me, { includeDeleted = false, query = "" } = {}) {
  const rows = await q(
    includeDeleted
      ? "SELECT * FROM personal_notes WHERE author_id=? AND deleted_at<>'' ORDER BY deleted_at DESC"
      : "SELECT * FROM personal_notes WHERE author_id=? AND deleted_at='' ORDER BY pinned DESC, updated_at DESC",
    me.id,
  );
  const qStr = String(query || "").trim().toLowerCase();
  const filtered = qStr
    ? rows.filter((n) =>
        [n.title, n.body, n.entityLabel, n.entityType, n.createdAt]
          .join(" ")
          .toLowerCase()
          .includes(qStr),
      )
    : rows;
  return filtered.map((n) => ({ ...n, pinned: Boolean(n.pinned) }));
}

export async function createPersonalNote(q, me, input) {
  const ts = now();
  const requestedId = str(input.id || "", 40);
  const id = /^RR-N-[A-Z0-9-]{4,36}$/i.test(requestedId)
    ? requestedId
    : "RR-N-" + randomUUID().slice(0, 8).toUpperCase();
  const title = str(input.title || "", 160) || "Quick Note";
  const body = str(input.body || "", 12000);
  const pinned = input.pinned ? 1 : 0;
  const entityType = str(input.entityType || "", 40);
  const entityId = str(input.entityId || "", 80);
  const entityLabel = str(input.entityLabel || "", 160);

  await q(
    "INSERT INTO personal_notes(id,author_id,title,body,pinned,entity_type,entity_id,entity_label,deleted_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    id,
    me.id,
    title,
    body,
    pinned,
    entityType,
    entityId,
    entityLabel,
    "",
    ts,
    ts,
  );
  const [note] = await q("SELECT * FROM personal_notes WHERE id=? AND author_id=?", id, me.id);
  return { ...note, pinned: Boolean(note.pinned) };
}

export async function updatePersonalNote(q, me, noteId, patch, { recordHistory = true } = {}) {
  const [existing] = await q(
    "SELECT * FROM personal_notes WHERE id=? AND author_id=?",
    noteId,
    me.id,
  );
  if (!existing) fail("Personal note not found.", 404);
  const ts = now();
  if (recordHistory) {
    await q(
      "INSERT INTO personal_note_revisions(id,note_id,title,body,entity_type,entity_id,entity_label,created_at) VALUES(?,?,?,?,?,?,?,?)",
      randomUUID(),
      existing.id,
      existing.title,
      existing.body,
      existing.entityType,
      existing.entityId,
      existing.entityLabel,
      ts,
    );
    const revs = await q(
      "SELECT id FROM personal_note_revisions WHERE note_id=? ORDER BY created_at DESC",
      existing.id,
    );
    if (revs.length > 40) {
      for (const stale of revs.slice(40)) {
        await q("DELETE FROM personal_note_revisions WHERE id=?", stale.id);
      }
    }
  }
  const title = patch.title !== undefined ? (str(patch.title, 160) || "Quick Note") : existing.title;
  const body = patch.body !== undefined ? str(patch.body, 12000) : existing.body;
  const pinned = patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : existing.pinned;
  const entityType = patch.entityType !== undefined ? str(patch.entityType, 40) : existing.entityType;
  const entityId = patch.entityId !== undefined ? str(patch.entityId, 80) : existing.entityId;
  const entityLabel = patch.entityLabel !== undefined ? str(patch.entityLabel, 160) : existing.entityLabel;

  await q(
    "UPDATE personal_notes SET title=?, body=?, pinned=?, entity_type=?, entity_id=?, entity_label=?, updated_at=? WHERE id=? AND author_id=?",
    title,
    body,
    pinned,
    entityType,
    entityId,
    entityLabel,
    ts,
    existing.id,
    me.id,
  );
  const [updated] = await q("SELECT * FROM personal_notes WHERE id=? AND author_id=?", existing.id, me.id);
  return { ...updated, pinned: Boolean(updated.pinned) };
}

export async function listNoteRevisions(q, me, noteId) {
  const [note] = await q("SELECT id FROM personal_notes WHERE id=? AND author_id=?", noteId, me.id);
  if (!note) fail("Personal note not found.", 404);
  return q(
    "SELECT * FROM personal_note_revisions WHERE note_id=? ORDER BY created_at DESC LIMIT 40",
    noteId,
  );
}

export async function softDeletePersonalNote(q, me, noteId) {
  const [existing] = await q("SELECT id FROM personal_notes WHERE id=? AND author_id=?", noteId, me.id);
  if (!existing) fail("Personal note not found.", 404);
  const ts = now();
  await q("UPDATE personal_notes SET deleted_at=?, updated_at=? WHERE id=? AND author_id=?", ts, ts, noteId, me.id);
  return { ok: true, id: noteId, deletedAt: ts };
}

export async function restorePersonalNote(q, me, noteId) {
  const [existing] = await q("SELECT id FROM personal_notes WHERE id=? AND author_id=?", noteId, me.id);
  if (!existing) fail("Personal note not found.", 404);
  const ts = now();
  await q("UPDATE personal_notes SET deleted_at='', updated_at=? WHERE id=? AND author_id=?", ts, noteId, me.id);
  const [updated] = await q("SELECT * FROM personal_notes WHERE id=? AND author_id=?", noteId, me.id);
  return { ...updated, pinned: Boolean(updated.pinned) };
}

export async function purgePersonalNote(q, me, noteId) {
  const [existing] = await q("SELECT id FROM personal_notes WHERE id=? AND author_id=?", noteId, me.id);
  if (!existing) fail("Personal note not found.", 404);
  await q("DELETE FROM personal_notes WHERE id=? AND author_id=?", noteId, me.id);
  return { ok: true, id: noteId };
}

/* ==================== 2. CONFIDENTIAL COMPLAINTS ==================== */

function canSeeComplaint(me, row) {
  if (row.authorId === me.id) return true;
  if (me.role === "Owner") return ["Owner & HR", "Owner Only"].includes(row.recipientScope);
  if (me.role === "HR") return ["Owner & HR", "HR Only"].includes(row.recipientScope);
  return false;
}

export async function listComplaints(q, me) {
  const rows = await q("SELECT * FROM confidential_complaints ORDER BY created_at DESC");
  return rows
    .filter((r) => canSeeComplaint(me, r))
    .map((r) => ({
      ...r,
      anonymous: Boolean(r.anonymous),
      authorName: r.anonymous && r.authorId !== me.id ? "Anonymous Employee" : r.authorName,
      authorId: r.anonymous && r.authorId !== me.id ? "" : r.authorId,
    }));
}

export async function createComplaint(q, me, input) {
  const recipientScope = COMPLAINT_SCOPES.includes(input.recipientScope)
    ? input.recipientScope
    : "Owner & HR";
  const category = str(input.category || "Workplace", 80) || "Workplace";
  const subject = required(input.subject, "Complaint subject");
  const details = required(input.details, "Complaint details");
  const anonymous = input.anonymous ? 1 : 0;
  const ts = now();
  const id = "RR-CMP-" + randomUUID().slice(0, 8).toUpperCase();

  await q(
    "INSERT INTO confidential_complaints(id,author_id,author_name,recipient_scope,category,subject,details,anonymous,status,reviewed_by,resolution_note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,
    me.id,
    me.name,
    recipientScope,
    category,
    subject,
    details,
    anonymous,
    "Submitted",
    null,
    "",
    ts,
    ts,
  );

  // Notify authorized recipients without exposing anonymous identity
  const targetRoles =
    recipientScope === "Owner Only"
      ? ["Owner"]
      : recipientScope === "HR Only"
        ? ["HR"]
        : ["Owner", "HR"];
  const recipients = await q(
    `SELECT id FROM staff WHERE active=1 AND role IN (${targetRoles.map(() => "?").join(",")})`,
    ...targetRoles,
  );
  for (const r of recipients) {
    if (r.id === me.id) continue;
    await pushNotification(q, {
      userId: r.id,
      category: "complaint",
      title: "New Confidential Complaint",
      message: `${category}: ${subject.slice(0, 90)}`,
      entityType: "complaint",
      entityId: id,
      priority: "High",
    });
  }

  const [created] = await q("SELECT * FROM confidential_complaints WHERE id=?", id);
  return { ...created, anonymous: Boolean(created.anonymous) };
}

export async function updateComplaint(q, me, id, input) {
  const [existing] = await q("SELECT * FROM confidential_complaints WHERE id=?", id);
  if (!existing) fail("Complaint not found.", 404);
  if (!["Owner", "HR"].includes(me.role) || !canSeeComplaint(me, existing))
    fail("You do not have permission to update this complaint.", 403);
  const status = COMPLAINT_STATUSES.includes(input.status) ? input.status : existing.status;
  const resolutionNote =
    input.resolutionNote !== undefined
      ? str(input.resolutionNote, 2000)
      : existing.resolutionNote;
  const ts = now();
  await q(
    "UPDATE confidential_complaints SET status=?, resolution_note=?, reviewed_by=?, updated_at=? WHERE id=?",
    status,
    resolutionNote,
    me.id,
    ts,
    id,
  );
  const [updated] = await q("SELECT * FROM confidential_complaints WHERE id=?", id);
  return {
    ...updated,
    anonymous: Boolean(updated.anonymous),
    authorName: updated.anonymous && updated.authorId !== me.id ? "Anonymous Employee" : updated.authorName,
    authorId: updated.anonymous && updated.authorId !== me.id ? "" : updated.authorId,
  };
}

/* ==================== 3. STRUCTURED NOTIFICATIONS ==================== */

export async function pushNotification(
  q,
  { userId, category = "system", title, message, entityType = "", entityId = "", priority = "Normal" },
) {
  if (!userId || !title) return null;
  if (entityId) {
    const existing = await q(
      "SELECT id FROM notifications WHERE user_id=? AND category=? AND entity_id=? AND read_at='' LIMIT 1",
      userId,
      category,
      entityId,
    );
    if (existing.length) return existing[0].id;
  }
  const id = randomUUID();
  await q(
    "INSERT INTO notifications(id,user_id,category,title,message,entity_type,entity_id,priority,read_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,
    userId,
    str(category, 40),
    str(title, 140),
    str(message || "", 500),
    str(entityType, 40),
    str(entityId, 80),
    str(priority, 20) || "Normal",
    "",
    now(),
  );
  return id;
}

export async function listNotifications(q, me, { unreadOnly = false, limit = 40 } = {}) {
  const rows = await q(
    unreadOnly
      ? "SELECT * FROM notifications WHERE user_id=? AND read_at='' ORDER BY created_at DESC LIMIT ?"
      : "SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT ?",
    me.id,
    Math.min(100, Math.max(1, Number(limit || 40))),
  );
  const [{ cnt }] = await q(
    "SELECT COUNT(*) AS cnt FROM notifications WHERE user_id=? AND read_at=''",
    me.id,
  );
  return { items: rows, unreadCount: Number(cnt || 0) };
}

export async function markNotificationRead(q, me, idOrAll) {
  const ts = now();
  if (idOrAll === "all") {
    await q("UPDATE notifications SET read_at=? WHERE user_id=? AND read_at=''", ts, me.id);
    return { ok: true };
  }
  await q(
    "UPDATE notifications SET read_at=? WHERE id=? AND user_id=? AND read_at=''",
    ts,
    required(idOrAll, "Notification ID"),
    me.id,
  );
  return { ok: true };
}
