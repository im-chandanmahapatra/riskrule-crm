/* Isolated Frontend Service Contracts (In-Memory Ephemeral Stores — Zero Sensitive localStorage Persistence).
   1. Personal Quick Notes (author-private, undo/redo, trash recovery, pin, entity linking)
   2. Confidential Complaints (Employee -> HR/Owner private channel, separated from general chat)
   3. Future Intelligent AI Lead Assignment Policy (contract & dry-run allocation preview) */

import { hooks } from "./hooks.mjs";

const memoryFallback = new Map();
const SENSITIVE_STORAGE_PREFIXES = [
  "riskrule_personal_notes_v1_",
  "riskrule_confidential_complaints_v1",
  "riskrule_ai_assignment_contract_v1",
];

function purgeLegacyLocalStorage() {
  try {
    if (typeof localStorage === "undefined") return;
    const keysToDelete = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && SENSITIVE_STORAGE_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) localStorage.removeItem(k);
  } catch {}
}

purgeLegacyLocalStorage();

export function clearSensitiveStores() {
  memoryFallback.clear();
  undoStacks.clear();
  noteIdMap.clear();
  purgeLegacyLocalStorage();
}

function readStore(key, fallback) {
  return memoryFallback.has(key) ? memoryFallback.get(key) : fallback;
}

function writeStore(key, value) {
  memoryFallback.set(key, value);
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const isBrowser = typeof window !== "undefined" && typeof fetch === "function";

async function apiReq(url, method = "GET", body = null) {
  if (!isBrowser) return null;
  const opts = {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : {},
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(json?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return json;
}

/* ==================== 1. PERSONAL QUICK NOTES ==================== */
const undoStacks = new Map(); // noteId -> { past: [], future: [] }
const noteIdMap = new Map(); // client temporary id -> server id

function notesKey(userId) {
  return `riskrule_personal_notes_v1_${userId || "anon"}`;
}

export const notesService = {
  isSimulated: false,
  contractName: "POST/PATCH/DELETE /api/personal-notes (Live)",

  async hydrate(userId, onUpdate) {
    if (!isBrowser || !userId) return;
    try {
      const [activeRes, trashRes] = await Promise.all([
        apiReq("/api/personal-notes"),
        apiReq("/api/personal-notes?deleted=1"),
      ]);
      if (!activeRes && !trashRes) return;
      const merged = [...(activeRes?.items || []), ...(trashRes?.items || [])];
      writeStore(notesKey(userId), merged);
      if (typeof onUpdate === "function") onUpdate();
    } catch {}
  },

  list(userId, { includeDeleted = false, query = "" } = {}) {
    const all = readStore(notesKey(userId), []);
    const q = String(query || "").trim().toLowerCase();
    return all
      .filter((n) => (includeDeleted ? Boolean(n.deletedAt) : !n.deletedAt))
      .filter((n) => {
        if (!q) return true;
        return [n.title, n.body, n.entityLabel, n.entityType, n.createdAt]
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        if (!includeDeleted && Boolean(b.pinned) !== Boolean(a.pinned))
          return b.pinned ? 1 : -1;
        return String(b.updatedAt || b.createdAt).localeCompare(
          String(a.updatedAt || a.createdAt),
        );
      });
  },

  get(userId, noteId) {
    return readStore(notesKey(userId), []).find((n) => n.id === noteId) || null;
  },

  create(userId, authorName, { title = "", body = "", entityType = "", entityId = "", entityLabel = "", pinned = false } = {}) {
    const all = readStore(notesKey(userId), []);
    const nowIso = new Date().toISOString();
    const note = {
      id: uid("RR-N"),
      authorId: userId,
      authorName: authorName || "You",
      title: String(title || "").trim() || "Quick Note",
      body: String(body || ""),
      pinned: Boolean(pinned),
      entityType: String(entityType || ""),
      entityId: String(entityId || ""),
      entityLabel: String(entityLabel || ""),
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: "",
    };
    all.unshift(note);
    writeStore(notesKey(userId), all);
    undoStacks.set(note.id, { past: [], future: [] });
    if (isBrowser) {
      apiReq("/api/personal-notes", "POST", {
        id: note.id,
        title: note.title,
        body: note.body,
        pinned: note.pinned,
        entityType: note.entityType,
        entityId: note.entityId,
        entityLabel: note.entityLabel,
      }).catch((err) => {
        hooks.toast(err.message || "Failed to save personal note.", "error");
        this.hydrate(userId, () => hooks.render());
      });
    }
    return note;
  },

  update(userId, noteId, patch, { recordHistory = true } = {}) {
    const all = readStore(notesKey(userId), []);
    const idx = all.findIndex((n) => n.id === noteId);
    if (idx === -1) return null;
    const prev = all[idx];
    if (recordHistory) {
      const stack = undoStacks.get(noteId) || { past: [], future: [] };
      stack.past.push({ title: prev.title, body: prev.body, entityType: prev.entityType, entityId: prev.entityId, entityLabel: prev.entityLabel });
      if (stack.past.length > 40) stack.past.shift();
      stack.future = [];
      undoStacks.set(noteId, stack);
    }
    const next = {
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    all[idx] = next;
    writeStore(notesKey(userId), all);
    if (isBrowser && !patch.deletedAt && patch.deletedAt !== "") {
      const serverId = noteIdMap.get(noteId) || noteId;
      apiReq(`/api/personal-notes/${encodeURIComponent(serverId)}`, "PATCH", {
        ...patch,
        recordHistory,
      }).catch((err) => {
        hooks.toast(err.message || "Failed to update personal note.", "error");
        this.hydrate(userId, () => hooks.render());
      });
    }
    return next;
  },

  canUndo(noteId) {
    return (undoStacks.get(noteId)?.past.length || 0) > 0;
  },

  canRedo(noteId) {
    return (undoStacks.get(noteId)?.future.length || 0) > 0;
  },

  undo(userId, noteId) {
    const stack = undoStacks.get(noteId);
    const current = this.get(userId, noteId);
    if (!stack?.past.length || !current) return current;
    const snapshot = stack.past.pop();
    stack.future.push({
      title: current.title,
      body: current.body,
      entityType: current.entityType,
      entityId: current.entityId,
      entityLabel: current.entityLabel,
    });
    return this.update(userId, noteId, snapshot, { recordHistory: false });
  },

  redo(userId, noteId) {
    const stack = undoStacks.get(noteId);
    const current = this.get(userId, noteId);
    if (!stack?.future.length || !current) return current;
    const snapshot = stack.future.pop();
    stack.past.push({
      title: current.title,
      body: current.body,
      entityType: current.entityType,
      entityId: current.entityId,
      entityLabel: current.entityLabel,
    });
    return this.update(userId, noteId, snapshot, { recordHistory: false });
  },

  togglePin(userId, noteId) {
    const note = this.get(userId, noteId);
    if (!note) return null;
    return this.update(userId, noteId, { pinned: !note.pinned }, { recordHistory: false });
  },

  softDelete(userId, noteId) {
    const serverId = noteIdMap.get(noteId) || noteId;
    if (isBrowser) apiReq(`/api/personal-notes/${encodeURIComponent(serverId)}`, "DELETE").catch((err) => {
      hooks.toast(err.message || "Failed to delete personal note.", "error");
      this.hydrate(userId, () => hooks.render());
    });
    return this.update(
      userId,
      noteId,
      { deletedAt: new Date().toISOString(), pinned: false },
      { recordHistory: false },
    );
  },

  restore(userId, noteId) {
    const serverId = noteIdMap.get(noteId) || noteId;
    if (isBrowser) apiReq(`/api/personal-notes/${encodeURIComponent(serverId)}/restore`, "POST", {}).catch((err) => {
      hooks.toast(err.message || "Failed to restore personal note.", "error");
      this.hydrate(userId, () => hooks.render());
    });
    return this.update(userId, noteId, { deletedAt: "" }, { recordHistory: false });
  },

  purge(userId, noteId) {
    const serverId = noteIdMap.get(noteId) || noteId;
    if (isBrowser) apiReq(`/api/personal-notes/${encodeURIComponent(serverId)}?purge=1`, "DELETE").catch((err) => {
      hooks.toast(err.message || "Failed to permanently delete personal note.", "error");
      this.hydrate(userId, () => hooks.render());
    });
    const all = readStore(notesKey(userId), []).filter((n) => n.id !== noteId);
    writeStore(notesKey(userId), all);
    undoStacks.delete(noteId);
  },
};

/* ==================== 2. CONFIDENTIAL COMPLAINTS ==================== */
const COMPLAINTS_KEY = "riskrule_confidential_complaints_v1";

export const complaintsService = {
  isSimulated: false,
  contractName: "GET/POST/PATCH /api/complaints (Live)",

  async hydrate(onUpdate) {
    if (!isBrowser) return;
    try {
      const res = await apiReq("/api/complaints");
      if (!res?.items) return;
      writeStore(COMPLAINTS_KEY, res.items.map((c) => ({ ...c, recipient: c.recipientScope || c.recipient })));
      if (typeof onUpdate === "function") onUpdate();
    } catch {}
  },

  listForUser(user) {
    const all = readStore(COMPLAINTS_KEY, []);
    if (!user) return [];
    if (["Owner", "HR"].includes(user.role)) return all;
    // Employees see ONLY their own submitted complaints — never teammates' complaints.
    return all.filter((c) => c.authorId === user.id);
  },

  submit(user, { recipient = "Owner & HR", category = "Workplace Concern", subject = "", details = "", anonymous = false }) {
    const all = readStore(COMPLAINTS_KEY, []);
    const nowIso = new Date().toISOString();
    const item = {
      id: uid("RR-CMP"),
      authorId: user.id,
      authorName: anonymous ? "Confidential Reporter" : user.name,
      authorRole: user.role,
      anonymous: Boolean(anonymous),
      recipient,
      category,
      subject: String(subject || "").trim(),
      details: String(details || "").trim(),
      status: "Submitted",
      resolutionNote: "",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    all.unshift(item);
    writeStore(COMPLAINTS_KEY, all);
    if (isBrowser) {
      apiReq("/api/complaints", "POST", {
        recipientScope: recipient,
        category,
        subject: item.subject,
        details: item.details,
        anonymous: item.anonymous,
      }).then((res) => {
        if (!res?.complaint) return;
        const cur = readStore(COMPLAINTS_KEY, []).map((c) =>
          c.id === item.id ? { ...res.complaint, recipient: res.complaint.recipientScope } : c,
        );
        writeStore(COMPLAINTS_KEY, cur);
        hooks.render();
      }).catch((err) => {
        hooks.toast(err.message || "Failed to submit confidential complaint.", "error");
        this.hydrate(() => hooks.render());
      });
    }
    return item;
  },

  updateStatus(user, id, status, resolutionNote = "") {
    if (!["Owner", "HR"].includes(user?.role)) return null;
    const all = readStore(COMPLAINTS_KEY, []);
    const idx = all.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    all[idx] = {
      ...all[idx],
      status,
      resolutionNote: resolutionNote || all[idx].resolutionNote,
      reviewedBy: user.name,
      updatedAt: new Date().toISOString(),
    };
    writeStore(COMPLAINTS_KEY, all);
    if (isBrowser) {
      apiReq(`/api/complaints/${encodeURIComponent(id)}`, "PATCH", {
        status,
        resolutionNote,
      }).catch((err) => {
        hooks.toast(err.message || "Failed to update complaint status.", "error");
        this.hydrate(() => hooks.render());
      });
    }
    return all[idx];
  },
};

/* ==================== 3. FUTURE INTELLIGENT AI ASSIGNMENT CONTRACT ==================== */
const AI_ASSIGN_KEY = "riskrule_ai_assignment_contract_v1";

const DEFAULT_AI_ASSIGN_CONFIG = {
  enabledInFutureBackend: false,
  mode: "manual", // manual | assisted_preview | future_auto
  maxActiveLeadsPerEmployee: 8,
  factors: {
    availability: true,
    currentWorkload: true,
    expertiseMatch: true,
    leadPriority: true,
    customerContinuity: true,
    shiftSchedule: true,
    fairnessCap: true,
    humanOverrideAlwaysAllowed: true,
  },
};

export const aiAssignmentContract = {
  isSimulated: false,
  contractName: "GET/POST /api/hr/lead-assignment-rules (Live)",

  async hydrate(onUpdate) {
    if (!isBrowser) return;
    try {
      const res = await apiReq("/api/hr/lead-assignment-rules");
      if (!res) return;
      const cur = this.getConfig();
      writeStore(AI_ASSIGN_KEY, {
        ...cur,
        enabledInFutureBackend: Boolean(res.enabled),
        mode: res.mode === "round_robin" ? "future_auto" : cur.mode,
        maxActiveLeadsPerEmployee: Number(res.maxActivePerEmployee || cur.maxActiveLeadsPerEmployee),
        factors: {
          ...cur.factors,
          availability: Boolean(res.respectAvailability),
          customerContinuity: Boolean(res.preferCustomerContinuity),
        },
      });
      if (typeof onUpdate === "function") onUpdate();
    } catch {}
  },

  getConfig() {
    const saved = readStore(AI_ASSIGN_KEY, null);
    return saved ? { ...DEFAULT_AI_ASSIGN_CONFIG, ...saved, factors: { ...DEFAULT_AI_ASSIGN_CONFIG.factors, ...(saved.factors || {}) } } : DEFAULT_AI_ASSIGN_CONFIG;
  },

  saveConfig(patch) {
    const next = {
      ...this.getConfig(),
      ...patch,
      factors: { ...this.getConfig().factors, ...(patch.factors || {}) },
    };
    writeStore(AI_ASSIGN_KEY, next);
    if (isBrowser) {
      apiReq("/api/hr/lead-assignment-rules", "POST", {
        enabled: Boolean(next.enabledInFutureBackend),
        mode: next.mode === "future_auto" ? "round_robin" : "balanced",
        respectAvailability: Boolean(next.factors?.availability),
        preferCustomerContinuity: Boolean(next.factors?.customerContinuity),
        maxActivePerEmployee: Number(next.maxActiveLeadsPerEmployee || 15),
      }).catch((err) => {
        hooks.toast(err.message || "Failed to save lead assignment policy.", "error");
        this.hydrate(() => hooks.render());
      });
    }
    return next;
  },

  /* Pure dry-run preview showing how future balanced round-robin allocation would distribute
     unassigned leads across available employees, leaving remainder in the unallocated queue. */
  previewDistribution(unassignedLeads, employees) {
    const eligible = (employees || []).filter(
      (e) => e.active && e.role === "Employee" && (e.availability || "Available") === "Available",
    );
    const total = (unassignedLeads || []).length;
    if (!eligible.length || !total) {
      return { allocations: [], remainder: total, eligibleCount: eligible.length };
    }
    const perPerson = Math.floor(total / eligible.length);
    const remainder = total - perPerson * eligible.length;
    return {
      eligibleCount: eligible.length,
      remainder,
      allocations: eligible.map((e) => ({
        employeeId: e.id,
        name: e.name,
        team: e.team,
        availability: e.availability || "Available",
        proposedCount: perPerson,
      })),
    };
  },
};
