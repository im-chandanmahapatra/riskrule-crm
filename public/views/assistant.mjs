/* Consolidated Ask AI Workspace:
   Tabs: Ask RiskRule | Knowledge Base
   Role-aware suggested prompts (Support vs HR), clear distinction between AI-Assisted
   responses vs Verified Company Documentation, and one-click Insert into Ticket Composer. */
import { safe as h } from "../lib/ui-model.mjs";
import {
  askAiTab,
  assistantTicketId,
  data,
  kbCategory,
  kbQuery,
  selectedArticle,
  selectedTicket,
  set,
} from "../core/state.mjs";
import { article, isHr, ticket } from "../core/state-selectors.mjs";
import { ticketCategories } from "../lib/constants.mjs";
import { permanentTicketId } from "../lib/identity.mjs";
import { badge, moment } from "../lib/format.mjs";
import { btn, empty, opts } from "../lib/html.mjs";
import { icon } from "../lib/icons.mjs";

const SUPPORT_PROMPTS = [
  "How do I synchronize my broker account with RiskRule?",
  "Help me diagnose Ticket #001 broker synchronization issue",
  "How should I handle a Razorpay UPI payment deducted without plan activation?",
  "Why is Lunar AI not generating trade reviews for a customer?",
  "Can support unlock a customer's Daily Max Loss lockout?",
  "What are our official SLA targets and escalation matrix?",
];

const HR_PROMPTS = [
  "What are our official SLA targets and escalation matrix?",
  "Summarize RiskRule employee shift & attendance policies",
  "How should support escalate high-priority customer tickets to HR or Owner?",
  "What troubleshooting steps should new support hires learn during onboarding?",
];

function formatMultiline(text) {
  return String(text || "")
    .split(/\n{2,}/)
    .map((para) => `<p>${h(para).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export function askRiskRuleView() {
  const history = data.assistantHistory || [];
  const tickets = (data.tickets || []).filter((t) => t.status !== "Closed");
  const attached = assistantTicketId ? ticket(assistantTicketId) : null;
  const fallbackTicket = attached || (selectedTicket ? ticket(selectedTicket) : tickets[0] || null);
  const prompts = isHr() ? HR_PROMPTS : SUPPORT_PROMPTS;
  const isLiveLlm = data.assistantEngine === "gemini";
  const engineLabel = isLiveLlm
    ? "AI-Assisted · Gemini + RiskRule KB"
    : "AI-Assisted · Local KB Retrieval Engine";

  const quickChips = `<div class="prompt-chips">${prompts
    .map(
      (p) =>
        `<button type="button" class="prompt-chip" data-op="quickAsk" data-id="${h(p)}">${icon("sparkle")}<span>${h(p)}</span></button>`,
    )
    .join("")}</div>`;

  const feed = history.length
    ? `<div class="assistant-feed">${history
        .map((m) => {
          const isUser = m.role === "user";
          const linkedTicket = m.ticketId ? ticket(m.ticketId) : fallbackTicket;
          const sources = (m.sources || []).length
            ? `<div class="assistant-sources"><span>Verified Company Docs:</span>${m.sources
                .map(
                  (s) =>
                    `<button type="button" class="source-chip" data-op="openKbArticle" data-id="${h(s.id || s.slug)}">${icon("book")}${h(s.title)}</button>`,
                )
                .join("")}</div>`
            : "";
          const draftBox = m.draftReply
            ? `<div class="draft-reply-box">
                <div class="draft-reply-head">
                  <strong>Suggested Customer Response Draft</strong>
                  <div class="actions">
                    ${btn("Copy response", "copyText", m.draftReply, false, "copy")}
                    ${
                      linkedTicket && !isHr()
                        ? btn(
                            "Insert into " + permanentTicketId(linkedTicket),
                            "useDraftInTicket",
                            linkedTicket.id + "|" + m.id,
                            true,
                            "send",
                          )
                        : ""
                    }
                  </div>
                </div>
                <p>${h(m.draftReply)}</p>
              </div>`
            : "";
          return `<article class="assistant-msg ${isUser ? "is-user" : "is-bot"}">
            <div class="assistant-msg-head">
              <strong>${isUser ? h(data.me.name) : "Ask AI · RiskRule Assistant"}</strong>
              ${!isUser ? `<span class="badge lavender">${isLiveLlm ? "AI-Assisted" : "KB Retrieval"}</span>` : ""}
              ${m.ticketId && ticket(m.ticketId) ? `<span class="badge warn">${h(permanentTicketId(ticket(m.ticketId)))}</span>` : ""}
              <time>${h(moment(m.createdAt))}</time>
            </div>
            <div class="assistant-msg-body">${formatMultiline(m.body)}</div>
            ${sources}
            ${draftBox}
          </article>`;
        })
        .join("")}</div>`
    : `<div class="assistant-welcome">
        <div class="welcome-badge">${icon("sparkle")}</div>
        <h3>${isHr() ? "Ask AI · HR & Operations Assistant" : "Ask AI · RiskRule Support Assistant"}</h3>
        <p class="muted">${
          isHr()
            ? "Find internal company policies, SLA standards, onboarding playbooks, and operational guidance grounded in verified RiskRule documentation."
            : "Get troubleshooting procedures, verified Knowledge Base references, escalation guidance, and customer response drafts you can insert directly into any support ticket."
        }</p>
        ${quickChips}
      </div>`;

  return `<div class="assistant-shell">
    <section class="panel assistant-panel">
      <header class="assistant-bar">
        <div class="assistant-context">
          ${
            !isHr()
              ? `<label class="inline-field">
                  <span>Ticket context</span>
                  <select id="assistant-ticket-context" aria-label="Attach support ticket context">${opts(
                    tickets.map((t) => [
                      t.id,
                      `${permanentTicketId(t)} (${t.code}) · ${t.customerName}`,
                    ]),
                    assistantTicketId,
                    "General platform query",
                  )}</select>
                </label>`
              : `<span class="badge lavender">HR Policy &amp; Ops Mode</span>`
          }
          ${attached ? `<span class="badge warn">${h(permanentTicketId(attached))} · ${h(attached.priority)}</span>` : ""}
        </div>
        <div class="actions">
          <span class="engine-pill" title="AI responses are grounded in RiskRule Knowledge Base. Configure GEMINI_API_KEY in backend phase for live LLM synthesis.">${icon("sparkle")}${h(engineLabel)}</span>
          ${history.length ? btn("Clear chat", "clearAssistant", "", "ghost") : ""}
        </div>
      </header>
      ${feed}
      ${history.length ? `<div class="assistant-quick-strip">${quickChips}</div>` : ""}
      <form class="assistant-composer" id="ask-riskrule-form">
        <input type="text" name="question" required maxlength="1000" autocomplete="off" placeholder="${
          isHr()
            ? "Ask about internal policies, SLA expectations, or onboarding playbooks…"
            : "Ask about broker sync, ticket #001, Razorpay billing, Lunar AI, or escalation policy…"
        }" aria-label="Ask AI a question">
        <button type="submit" class="btn primary">${icon("send")}Ask</button>
      </form>
    </section>
  </div>`;
}

export function knowledgeBaseView() {
  const all = data.kbArticles || [];
  const needle = kbQuery.trim().toLowerCase();
  const filtered = all.filter((a) => {
    if (kbCategory && a.category !== kbCategory) return false;
    if (!needle) return true;
    return [a.title, a.category, a.summary, a.body, a.tags]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  const activeId = filtered.some(
    (a) => a.id === selectedArticle || a.slug === selectedArticle,
  )
    ? selectedArticle
    : filtered[0]?.id || "";
  if (activeId !== selectedArticle) set({ selectedArticle: activeId });

  const active = activeId ? article(activeId) : null;
  const canManageKb = ["Owner", "Manager"].includes(data.me?.role);

  const categories = ["", ...ticketCategories];
  const categoryBar = `<div class="pill-tabs" role="group" aria-label="Filter knowledge base by category">${categories
    .map(
      (cat) =>
        `<button type="button" data-op="kbCategory" data-id="${h(cat)}" aria-pressed="${kbCategory === cat}">${h(cat || "All topics")}</button>`,
    )
    .join("")}</div>`;

  const listPanel = `<section class="panel kb-list-panel">
    <div class="toolbar">
      <label class="search-box">${icon("search")}<input id="kb-search" type="search" placeholder="Search verified playbooks, brokers, billing, or SLA…" aria-label="Search knowledge base" value="${h(kbQuery)}"></label>
      ${canManageKb ? btn("New article", "newKbArticle", "", true, "plus") : ""}
    </div>
    ${categoryBar}
    ${
      filtered.length
        ? `<div class="kb-cards">${filtered
            .map(
              (a) => `<button type="button" class="kb-card${a.id === activeId ? " active" : ""}" data-op="selectArticle" data-id="${h(a.id)}">
                <div class="kb-card-top">${badge(a.category)}<span class="verified-doc-tag">${icon("check")}Verified Doc</span></div>
                <strong>${h(a.title)}</strong>
                <p>${h(a.summary)}</p>
              </button>`,
            )
            .join("")}</div>`
        : empty("Try a different search term or topic filter.", "No matching playbooks")
    }
  </section>`;

  const detailPanel = active
    ? `<section class="panel kb-detail" aria-label="Knowledge Base Article">
        <div class="kb-detail-head">
          <div>
            <div class="kb-card-top">${badge(active.category)}<span class="verified-doc-tag">${icon("check")}Verified Company Documentation</span></div>
            <h2>${h(active.title)}</h2>
            <p class="muted">${h(active.summary)}</p>
          </div>
          <div class="actions">
            ${btn(`Helpful (${active.helpfulCount || 0})`, "markKbHelpful", active.id, false, "check")}
            ${canManageKb ? btn("Edit", "editKbArticle", active.id, "ghost", "edit") : ""}
            ${canManageKb ? btn("Delete", "deleteKbArticle", active.id, "danger", "close") : ""}
          </div>
        </div>
        <div class="kb-body">${formatMultiline(active.body)}</div>
        ${
          active.replyTemplate
            ? `<div class="draft-reply-box">
                <div class="draft-reply-head"><strong>Verified Customer Response Template</strong>${btn("Copy template", "copyText", active.replyTemplate, false, "copy")}</div>
                <p>${h(active.replyTemplate)}</p>
              </div>`
            : ""
        }
      </section>`
    : "";

  return `<div class="kb-layout">${listPanel}${detailPanel}</div>`;
}

export function askAiWorkspaceView() {
  const kbCount = (data.kbArticles || []).length;
  const tabs = `<div class="workspace-tabs" role="tablist" aria-label="Ask AI sections">${[
    ["ask", "Ask RiskRule AI"],
    ["kb", `Verified Knowledge Base (${kbCount})`],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="askAiTab" data-id="${id}" aria-selected="${askAiTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  return tabs + (askAiTab === "kb" ? knowledgeBaseView() : askRiskRuleView());
}
