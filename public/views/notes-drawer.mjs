/* Reusable Personal Quick Notes Drawer & Profile -> My Notes section.
   Shared between Employee and HR panels. Strictly private to the signed-in author.
   Persisted via the isolated local adapter (frontend-services.mjs) until backend persistence ships. */
import { safe as h } from "../lib/ui-model.mjs";
import {
  data,
  notesOpen,
  notesQuery,
  notesTab,
  selectedNoteId,
  set,
} from "../core/state.mjs";
import { notesService } from "../core/frontend-services.mjs";
import { buildCustomerIndex, permanentTicketId } from "../lib/identity.mjs";
import { badge, date, moment } from "../lib/format.mjs";
import { btn, empty, opts } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";

function formatDateTime(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return moment(iso);
  }
}

function entityOptions() {
  const idx = buildCustomerIndex(data);
  const items = [];
  for (const p of idx.profiles.slice(0, 30)) {
    items.push([`customer|${p.id}|${p.customerId} · ${p.name}`, `Customer · ${p.customerId} · ${p.name}`]);
  }
  for (const t of (data.tickets || []).slice(0, 30)) {
    items.push([`ticket|${t.id}|${permanentTicketId(t)} · ${t.customerName}`, `Ticket · ${permanentTicketId(t)} (${t.code}) · ${t.customerName}`]);
  }
  for (const l of (data.leads || []).slice(0, 30)) {
    items.push([`lead|${l.id}|Lead · ${l.name}`, `Lead · ${l.name}`]);
  }
  return items;
}

function noteListMarkup(notes, activeId, isTrash) {
  if (!notes.length) {
    return empty(
      isTrash
        ? "Deleted notes appear here for quick recovery."
        : "Capture private reminders, call context, or follow-up details without interrupting your work.",
      isTrash ? "Trash is empty" : "No personal notes yet",
      isTrash ? "" : btn("Create first note", "newPersonalNote", "", true, "plus"),
    );
  }
  return `<div class="notes-list">${notes
    .map((n) => {
      const active = n.id === activeId;
      return `<div class="note-card${active ? " active" : ""}${n.pinned ? " is-pinned" : ""}">
        <button type="button" class="note-card-select" data-op="selectPersonalNote" data-id="${h(n.id)}">
          <div class="note-card-top">
            <strong>${n.pinned ? icon("pin") : ""}${h(n.title)}</strong>
            <time>${h(date(n.updatedAt || n.createdAt))}</time>
          </div>
          <p>${h((n.body || "Empty note…").slice(0, 110))}</p>
          <div class="note-card-meta">
            <small>${h(formatDateTime(n.createdAt))}</small>
            ${n.entityLabel ? `<span class="badge info">${h(n.entityLabel)}</span>` : ""}
          </div>
        </button>
        <div class="note-card-actions">
          ${
            isTrash
              ? `${btn("Recover", "restorePersonalNote", n.id, false, "history")}${btn("Delete permanently", "purgePersonalNote", n.id, "ghost", "trash")}`
              : `<button type="button" class="icon-btn" data-op="pinPersonalNote" data-id="${h(n.id)}" title="${n.pinned ? "Unpin note" : "Pin note"}" aria-label="${n.pinned ? "Unpin note" : "Pin note"}">${icon("pin")}</button>
                 <button type="button" class="icon-btn" data-op="deletePersonalNote" data-id="${h(n.id)}" title="Move to trash" aria-label="Move to trash">${icon("trash")}</button>`
          }
        </div>
      </div>`;
    })
    .join("")}</div>`;
}

function noteEditorMarkup(note) {
  if (!note) {
    return `<div class="note-editor-empty">${empty(
      "Select a note to edit or create a new private note.",
      "No note selected",
      btn("New note", "newPersonalNote", "", true, "plus"),
    )}</div>`;
  }
  const userId = data.me?.id;
  const canUndo = notesService.canUndo(note.id);
  const canRedo = notesService.canRedo(note.id);
  const selectedEntity = note.entityType && note.entityId
    ? `${note.entityType}|${note.entityId}|${note.entityLabel}`
    : "";
  return `<form class="note-editor" id="personal-note-form" data-note-id="${h(note.id)}">
    <div class="note-editor-toolbar">
      <div class="actions">
        <button type="button" class="btn ghost" data-op="undoPersonalNote" data-id="${h(note.id)}" ${canUndo ? "" : "disabled"} title="Undo last edit">${icon("undo")}Undo</button>
        <button type="button" class="btn ghost" data-op="redoPersonalNote" data-id="${h(note.id)}" ${canRedo ? "" : "disabled"} title="Redo edit">${icon("redo")}Redo</button>
        <button type="button" class="btn ghost" data-op="pinPersonalNote" data-id="${h(note.id)}" title="${note.pinned ? "Unpin" : "Pin"}">${icon("pin")}${note.pinned ? "Pinned" : "Pin"}</button>
      </div>
      <div class="actions">
        <span class="note-saved-pill">${icon("check", 13)}Saved</span>
        <button type="submit" class="btn primary">${icon("check", 16)}Save</button>
        <button type="button" class="btn ghost" data-op="deletePersonalNote" data-id="${h(note.id)}" title="Delete note">${icon("trash", 16)}</button>
      </div>
    </div>
    <input type="text" name="title" class="note-title-input" value="${h(note.title)}" maxlength="120" placeholder="Note title…" aria-label="Note title">
    <label class="inline-field note-link-field">
      <span>Link to record (optional)</span>
      <select name="entity" aria-label="Link note to customer, ticket, or lead">${opts(entityOptions(), selectedEntity, "No linked record")}</select>
    </label>
    <textarea name="body" rows="8" maxlength="4000" placeholder="Write private operational notes, customer context, or reminders…" aria-label="Note contents">${h(note.body)}</textarea>
    <div class="note-editor-footer">
      <small><strong>${h(note.id)}</strong> · Author: ${h(note.authorName || data.me?.name || "You")}</small>
      <small>Created: ${h(formatDateTime(note.createdAt))} · Updated: ${h(formatDateTime(note.updatedAt))}</small>
    </div>
  </form>`;
}

export function personalNotesBody({ embedded = false } = {}) {
  const userId = data?.me?.id;
  if (!userId) return "";
  const isTrash = notesTab === "trash";
  const activeNotes = notesService.list(userId, { includeDeleted: false, query: notesQuery });
  const trashedNotes = notesService.list(userId, { includeDeleted: true, query: notesQuery });
  const visible = isTrash ? trashedNotes : activeNotes;

  const activeId = visible.some((n) => n.id === selectedNoteId)
    ? selectedNoteId
    : visible[0]?.id || "";
  if (activeId !== selectedNoteId) set({ selectedNoteId: activeId });
  const currentNote = !isTrash && activeId ? notesService.get(userId, activeId) : null;

  return `<div class="notes-workspace${embedded ? " is-embedded" : ""}">
    <div class="notes-head-meta">
      <span class="badge info">${icon("lock")}Private to ${h(data.me.name)}</span>
      <span class="contract-pill" title="${h(notesService.contractName)}">Synced · Private</span>
    </div>
    <div class="notes-controls">
      <label class="search-box">${icon("search")}<input id="${embedded ? "profile-notes-search" : "drawer-notes-search"}" type="search" placeholder="Search notes by text, date, or linked ID…" aria-label="Search personal notes" value="${h(notesQuery)}"></label>
      ${btn("New note", "newPersonalNote", "", true, "plus")}
    </div>
    <div class="pill-tabs" role="tablist" aria-label="Personal notes view">
      <button type="button" data-op="notesTab" data-id="active" aria-pressed="${!isTrash}">My Notes (${activeNotes.length})</button>
      <button type="button" data-op="notesTab" data-id="trash" aria-pressed="${isTrash}">Recently Deleted (${trashedNotes.length})</button>
    </div>
    <div class="notes-split">
      <div class="notes-col-list">${noteListMarkup(visible, activeId, isTrash)}</div>
      ${!isTrash ? `<div class="notes-col-editor">${noteEditorMarkup(currentNote)}</div>` : ""}
    </div>
  </div>`;
}

export function personalNotesDrawer() {
  if (!notesOpen) return "";
  return `<div class="drawer-backdrop" data-op="toggleNotes"></div>
  <aside class="notes-drawer" role="dialog" aria-label="Personal Quick Notes">
    <header class="drawer-head">
      <div>
        <h2>${icon("note")}Personal Notes</h2>
        <p class="muted">Private scratchpad — visible only to you.</p>
      </div>
      <button type="button" class="icon-btn" data-op="toggleNotes" aria-label="Close Personal Notes">${icon("close")}</button>
    </header>
    <div class="drawer-body">${personalNotesBody({ embedded: false })}</div>
  </aside>`;
}

export function myNotesProfileSection() {
  return `<section class="panel">
    <div class="section-head">
      <div>
        <h2>My Personal Notes</h2>
        <p class="muted">Accessible here under Profile → My Notes and anytime from the top-left Notes header button.</p>
      </div>
    </div>
    ${personalNotesBody({ embedded: true })}
  </section>`;
}
