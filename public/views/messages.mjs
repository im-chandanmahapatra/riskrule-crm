import { safe as h, dayKey } from "../lib/ui-model.mjs";
import {
  data,
  selectedConversation,
  teamSearch,
  teamTab,
  set,
} from "../core/state.mjs";
import { conversation, unreadMessageCount } from "../core/state-selectors.mjs";
import { complaintsService } from "../core/frontend-services.mjs";
import { availabilityStatuses } from "../lib/constants.mjs";
import { availabilityDot, badge, fileSize, initials, moment } from "../lib/format.mjs";
import { btn, empty, opts } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";

function conversationListItem(c, activeId) {
  const isGroup = c.kind === "group";
  const active = c.id === activeId;
  const unread = c.unreadCount || 0;
  return `<button type="button" class="conv-item${active ? " active" : ""}${unread ? " has-unread" : ""}" data-op="selectConversation" data-id="${h(c.id)}">
    <span class="conv-avatar">${
      isGroup
        ? `<span class="channel-hash">#</span>`
        : `<span class="initial-chip">${h(initials(c.displayName))}</span>${availabilityDot(c.peerAvailability)}`
    }</span>
    <span class="conv-meta">
      <span class="conv-top">
        <strong>${isGroup ? "#" + h(c.displayName) : h(c.displayName)}</strong>
        ${!isGroup && c.peerRole ? `<em class="role-tag">${h(c.peerRole)}</em>` : ""}
        ${unread ? `<span class="unread-pill">${unread}</span>` : ""}
      </span>
      <small>${
        c.lastMessage
          ? h(c.lastMessage.senderName.split(" ")[0] + ": " + c.lastMessage.body.slice(0, 56))
          : h(isGroup ? c.description || "Team channel" : "Start a conversation")
      }</small>
    </span>
  </button>`;
}

function messagesPane() {
  const convs = data.conversations || [];
  const needle = teamSearch.trim().toLowerCase();
  const filtered = convs.filter((c) => {
    if (!needle) return true;
    return [c.displayName, c.peerRole, c.peerTeam, c.description]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  const groups = filtered.filter((c) => c.kind === "group");
  const directs = filtered.filter((c) => c.kind === "direct");

  const activeId = filtered.some((c) => c.id === selectedConversation)
    ? selectedConversation
    : filtered[0]?.id || "";
  if (activeId !== selectedConversation) set({ selectedConversation: activeId });

  const activeConv = activeId ? conversation(activeId) : null;
  const msgs = activeConv
    ? (data.teamMessages || []).filter((m) => m.conversationId === activeConv.id)
    : [];

  const rail = `<aside class="chat-rail panel">
    <div class="chat-rail-head">
      <label class="search-box">${icon("search")}<input id="team-search" type="search" placeholder="Search channels or people…" aria-label="Search conversations" value="${h(teamSearch)}"></label>
      <div class="chat-rail-actions">
        ${btn("New chat", "newDirectMessage", "", true, "plus")}
        ${btn("New group", "newGroupChannel", "", false, "team")}
      </div>
    </div>
    <div class="conv-sections">
      <div class="conv-section">
        <p class="conv-label">Channels (${groups.length})</p>
        ${groups.length ? groups.map((c) => conversationListItem(c, activeId)).join("") : '<p class="muted lane-empty">No matching channels</p>'}
      </div>
      <div class="conv-section">
        <p class="conv-label">Direct Messages (${directs.length})</p>
        ${directs.length ? directs.map((c) => conversationListItem(c, activeId)).join("") : '<p class="muted lane-empty">No direct messages yet</p>'}
      </div>
    </div>
  </aside>`;

  let chatWindow = `<section class="panel chat-window">${empty(
    convs.length
      ? "Choose a channel or teammate from the left sidebar to read and reply."
      : "Start a private chat with a teammate, HR, or the Owner, or create a team channel.",
    convs.length ? "Select a conversation" : "No conversations yet",
    convs.length ? "" : btn("New chat", "newDirectMessage", "", true, "chat"),
    "chat",
  )}</section>`;

  if (activeConv) {
    const isGroup = activeConv.kind === "group";
    const memberNames = (activeConv.members || [])
      .map((m) => `${m.name} (${m.role})`)
      .join(", ");
    const convFiles = (data.chatAttachments || []).filter(
      (a) => a.ownerId === activeConv.id,
    );
    chatWindow = `<section class="panel chat-window" aria-label="Conversation">
      <header class="chat-head">
        <div class="chat-head-title">
          ${
            isGroup
              ? `<span class="channel-badge">#</span>`
              : `<span class="avatar">${h(initials(activeConv.displayName))}</span>`
          }
          <div>
            <h2>${isGroup ? "#" + h(activeConv.displayName) : h(activeConv.displayName)}</h2>
            <p class="muted">${
              isGroup
                ? h(activeConv.description || memberNames)
                : `${availabilityDot(activeConv.peerAvailability)} ${h(activeConv.peerAvailability)} · ${h(activeConv.peerRole)} · ${h(activeConv.peerTeam)}`
            }</p>
          </div>
        </div>
        <div class="actions">
          <label class="btn ghost file-upload-btn">${icon("paperclip")}Attach<input type="file" accept=".png,.jpg,.jpeg,.webp,.pdf,.csv,.txt" data-upload-kind="message" data-upload-id="${h(activeConv.id)}"></label>
          ${
            activeConv.unreadCount
              ? btn("Mark read", "markConvRead", activeConv.id, "ghost", "check")
              : `<span class="muted">${(activeConv.members || []).length} members</span>`
          }
        </div>
      </header>
      ${
        convFiles.length
          ? `<div class="chat-files-bar">${convFiles
              .slice(0, 5)
              .map(
                (a) =>
                  `<a class="attachment-chip" href="/api/attachments/${encodeURIComponent(a.id)}" download="${h(a.filename)}">${icon("file")}<span>${h(a.filename)}</span><small>${h(fileSize(a.sizeBytes))}</small></a>`,
              )
              .join("")}</div>`
          : ""
      }
      <div class="chat-messages">
        ${
          msgs.length
            ? (() => {
                const todayStr = dayKey();
                const yestStr = new Date(Date.parse(todayStr + "T00:00:00Z") - 86400000)
                  .toISOString()
                  .slice(0, 10);
                let prevDay = "";
                return msgs
                  .map((m) => {
                    const dayStr = String(m.createdAt || "").slice(0, 10);
                    let sep = "";
                    if (dayStr && dayStr !== prevDay) {
                      prevDay = dayStr;
                      const label =
                        dayStr === todayStr
                          ? "Today"
                          : dayStr === yestStr
                            ? "Yesterday"
                            : new Intl.DateTimeFormat("en-IN", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              }).format(new Date(dayStr + "T00:00:00Z"));
                      sep = `<div class="chat-date-sep" role="separator"><span>${h(label)}</span></div>`;
                    }
                    const mine = m.senderId === data.me.id;
                    return (
                      sep +
                      `<div class="chat-row${mine ? " is-mine" : ""}">
                        <span class="initial-chip" aria-hidden="true">${h(initials(m.senderName || "U"))}</span>
                        <article class="chat-bubble${mine ? " is-mine" : ""}">
                          <div class="bubble-meta">
                            <strong>${h(mine ? "You" : m.senderName)}</strong>
                            <span class="role-tag">${h(m.senderRole)}</span>
                            <time>${h(moment(m.createdAt))}</time>
                          </div>
                          <p>${h(m.body)}</p>
                        </article>
                      </div>`
                    );
                  })
                  .join("");
              })()
            : empty("Send the first message to start collaborating.", "Quiet channel", "", "chat")
        }
      </div>
      <form class="chat-composer" id="team-message-form" data-conv-id="${h(activeConv.id)}">
        <input type="text" name="body" required maxlength="2000" autocomplete="off" placeholder="${
          isGroup
            ? "Message #" + h(activeConv.displayName) + "…"
            : "Message " + h(activeConv.displayName) + " (" + h(activeConv.peerRole) + ")…"
        }" aria-label="Message text">
        <button type="submit" class="btn primary">${icon("send")}Send</button>
      </form>
    </section>`;
  }

  return `<div class="chat-layout">${rail}${chatWindow}</div>`;
}

function directoryPane() {
  const needle = teamSearch.trim().toLowerCase();
  const directory = (data.teamDirectory || []).filter((u) => {
    if (!needle) return true;
    return [u.name, u.role, u.team, u.availability]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  const roleOrder = { Owner: 0, HR: 1, Manager: 2, Employee: 3 };
  directory.sort(
    (a, b) =>
      (roleOrder[a.role] ?? 9) - (roleOrder[b.role] ?? 9) ||
      a.name.localeCompare(b.name),
  );

  return `<section class="panel">
    <div class="toolbar">
      <label class="search-box">${icon("search")}<input id="team-search" type="search" placeholder="Search colleagues by name, role (HR, Owner, Employee), or team…" aria-label="Search directory" value="${h(teamSearch)}"></label>
    </div>
    ${
      directory.length
        ? `<div class="member-grid">${directory
            .map(
              (u, i) => `<article class="member directory-card">
                <div class="member-head">
                  <span class="conv-avatar"><span class="initial-chip tone-${i % 6}">${h(initials(u.name))}</span>${availabilityDot(u.availability)}</span>
                  <div>
                    <h3>${h(u.name)}${u.id === data.me.id ? ' <small>(You)</small>' : ""}</h3>
                    <small>${h(u.role)} · ${h(u.team)}</small>
                  </div>
                </div>
                <footer>
                  ${badge(u.availability || "Available")}
                  ${
                    u.id !== data.me.id
                      ? btn("Message", "startDm", u.id, true, "chat")
                      : ""
                  }
                </footer>
              </article>`,
            )
            .join("")}</div>`
        : empty("No team members match your search.", "No colleagues found")
    }
  </section>`;
}

function announcementsPane() {
  const items = data.announcements || [];
  const canPost = ["Owner", "Manager", "HR"].includes(data.me.role);
  return `<section class="panel">
    <div class="section-head">
      <h2>Internal Announcements</h2>
      <div class="actions">
        <small>${items.length} posted</small>
        ${canPost ? btn("New announcement", "newAnnouncement", "", true, "plus") : ""}
      </div>
    </div>
    ${
      items.length
        ? `<div class="announcement-list">${items
            .map(
              (a) => `<article class="announcement-card${a.pinned ? " is-pinned" : ""}">
                <div class="announcement-head">
                  <div class="announcement-title">
                    ${icon("megaphone")}
                    <h3>${h(a.title)}</h3>
                  </div>
                  <div class="actions">
                    ${a.pinned ? '<span class="badge info">Pinned</span>' : ""}
                    ${badge(a.priority)}
                  </div>
                </div>
                <p>${h(a.body)}</p>
                <small>Posted by ${h(a.authorName)} (${h(a.authorRole)}) · ${h(moment(a.createdAt))}</small>
              </article>`,
            )
            .join("")}</div>`
        : empty("Important internal notices from Leadership and HR appear here.", "No announcements yet")
    }
  </section>`;
}

export function confidentialComplaintsPane() {
  const user = data.me;
  const isReviewer = ["Owner", "HR"].includes(user.role);
  const items = complaintsService.listForUser(user);

  const formCard = !isReviewer
    ? `<section class="panel">
        <div class="section-head">
          <div>
            <h2>Submit Confidential Complaint</h2>
            <p class="muted">Visible only to you, authorized HR, and the Owner — strictly separated from general team channels.</p>
          </div>
          <span class="contract-pill" title="${h(complaintsService.contractName)}">Live · Restricted</span>
        </div>
        <form id="confidential-complaint-form" class="complaint-form">
          <div class="field-row">
            <label class="field"><span>Recipient</span><select name="recipient">${opts(
              [
                ["Owner & HR", "Owner & HR"],
                ["Owner Only", "Owner Only"],
                ["HR Only", "HR Only"],
              ],
              "Owner & HR",
            )}</select></label>
            <label class="field"><span>Category</span><select name="category">${opts(
              [
                ["Workplace Concern", "Workplace Concern"],
                ["Workload & Fairness", "Workload & Fairness"],
                ["Team Conduct", "Team Conduct"],
                ["Policy / Compliance", "Policy / Compliance"],
                ["Other Confidential", "Other Confidential"],
              ],
              "Workplace Concern",
            )}</select></label>
          </div>
          <label class="field"><span>Subject</span><input type="text" name="subject" required maxlength="140" placeholder="Short summary of the concern…"></label>
          <label class="field"><span>Details</span><textarea name="details" rows="3" required maxlength="2000" placeholder="Describe what happened, relevant dates, and requested support…"></textarea></label>
          <label class="check-row"><input type="checkbox" name="anonymous"><span>Hide my name from display label (still private to authorized reviewers)</span></label>
          <div class="actions"><button type="submit" class="btn primary">${icon("lock")}Submit Confidentially</button></div>
        </form>
      </section>`
    : `<div class="banner is-burgundy" role="status">${icon("lock")}<div><strong>Confidential Complaints Inbox · Restricted Access (${user.role})</strong><p>Separated from general team chat. Employment actions remain human workflows in People / Employees.</p></div><span class="contract-pill" title="${h(complaintsService.contractName)}">Live · Restricted</span></div>`;

  const listCard = `<section class="panel">
    <div class="section-head">
      <h2>${isReviewer ? "Submitted Confidential Complaints" : "My Submitted Complaints"}</h2>
      <small>${items.length} record${items.length === 1 ? "" : "s"}</small>
    </div>
    ${
      items.length
        ? `<div class="announcement-list">${items
            .map(
              (c) => `<article class="announcement-card">
                <div class="announcement-head">
                  <div class="announcement-title">
                    ${icon("lock")}
                    <h3>${h(c.subject)}</h3>
                  </div>
                  <div class="actions">
                    ${badge(c.category)}
                    ${badge(c.status)}
                  </div>
                </div>
                <p>${h(c.details)}</p>
                <small>ID: <span class="mono-code">${h(c.id)}</span> · From: ${h(c.authorName)} · To: ${h(c.recipient)} · ${h(moment(c.createdAt))}${c.reviewedBy ? " · Reviewed by " + h(c.reviewedBy) : ""}</small>
                ${
                  isReviewer && c.status !== "Resolved"
                    ? `<div class="actions">
                        ${c.status === "Submitted" ? btn("Mark Under Review", "complaintStatus", c.id + "|Under Review", false) : ""}
                        ${btn("Mark Resolved", "complaintStatus", c.id + "|Resolved", true, "check")}
                      </div>`
                    : ""
                }
              </article>`,
            )
            .join("")}</div>`
        : empty(
            isReviewer
              ? "Confidential complaints submitted by employees appear here with restricted visibility."
              : "You have not submitted any confidential complaints.",
            "No confidential complaints",
          )
    }
  </section>`;

  return formCard + listCard;
}

export function teamMessagesView({ includeComplaints = true } = {}) {
  const unread = unreadMessageCount();
  const announcementsCount = (data.announcements || []).length;
  const membersCount = (data.teamDirectory || []).length;
  const complaintsCount = complaintsService.listForUser(data.me).length;

  const statusControl = `<div class="availability-bar">
    <span>My status:</span>
    ${availabilityDot(data.me.availability)}
    <select id="my-availability" aria-label="My availability status">${opts(
      availabilityStatuses.map((s) => [s, s]),
      data.me.availability || "Available",
    )}</select>
  </div>`;

  const tabs = `<div class="team-header-bar">
    <div class="section-nav" role="group" aria-label="Collaboration sections">
      <button type="button" data-op="teamTab" data-id="messages" aria-pressed="${teamTab === "messages"}">Messages${unread ? ` (${unread})` : ""}</button>
      <button type="button" data-op="teamTab" data-id="directory" aria-pressed="${teamTab === "directory"}">Directory (${membersCount})</button>
      <button type="button" data-op="teamTab" data-id="announcements" aria-pressed="${teamTab === "announcements"}">Announcements (${announcementsCount})</button>
      ${includeComplaints ? `<button type="button" data-op="teamTab" data-id="complaints" aria-pressed="${teamTab === "complaints"}">${icon("lock")}Confidential${complaintsCount ? ` (${complaintsCount})` : ""}</button>` : ""}
    </div>
    ${statusControl}
  </div>`;

  return (
    tabs +
    (teamTab === "directory"
      ? directoryPane()
      : teamTab === "announcements"
        ? announcementsPane()
        : teamTab === "complaints" && includeComplaints
          ? confidentialComplaintsPane()
          : messagesPane())
  );
}
