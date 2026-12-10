import { data, permission } from "./state.mjs";
import {
  pages,
  ownerPages,
  employeePages,
  hrPages,
  navGroups,
  ownerNavGroups,
  employeeNavGroups,
  hrNavGroups,
} from "../lib/constants.mjs";

let memoKey = null;
let memo = null;

function indexes() {
  if (
    memo &&
    memoKey === data &&
    memo.usersRef === data?.users &&
    memo.dirRef === data?.teamDirectory &&
    memo.plotsRef === data?.plots &&
    memo.leadsRef === data?.leads &&
    memo.ticketsRef === data?.tickets &&
    memo.convsRef === data?.conversations &&
    memo.kbRef === data?.kbArticles &&
    memo.notifRef === data?.supportNotifications
  ) {
    return memo;
  }
  const usersList = data?.users || [];
  const dirList = data?.teamDirectory || [];
  const personById = new Map();
  for (const u of usersList) personById.set(u.id, u);
  for (const u of dirList) personById.set(u.id, u);
  const plotById = new Map((data?.plots || []).map((v) => [v.id, v]));
  const leadById = new Map((data?.leads || []).map((v) => [v.id, v]));
  const ticketById = new Map((data?.tickets || []).map((v) => [v.id, v]));
  const convById = new Map((data?.conversations || []).map((v) => [v.id, v]));
  const articleByKey = new Map();
  for (const a of data?.kbArticles || []) {
    if (a.id) articleByKey.set(a.id, a);
    if (a.slug) articleByKey.set(a.slug, a);
  }
  const leadsArr = data?.leads || [];
  const queueList = leadsArr.filter((l) => !l.assigneeId && !l.private && !l.archivedAt);
  const openLeadsList = leadsArr.filter(
    (l) => !["Won", "Lost"].includes(l.stage) && !l.archivedAt,
  );
  const ticketsArr = data?.tickets || [];
  const openTicketsList = ticketsArr.filter(
    (t) => !["Resolved", "Closed"].includes(t.status),
  );
  const unreadMessages = (data?.conversations || []).reduce(
    (sum, c) => sum + (c.unreadCount || 0),
    0,
  );
  const unreadNotifications = (data?.supportNotifications || []).filter(
    (n) => !n.read,
  ).length;

  memoKey = data;
  memo = {
    usersRef: data?.users,
    dirRef: data?.teamDirectory,
    plotsRef: data?.plots,
    leadsRef: data?.leads,
    ticketsRef: data?.tickets,
    convsRef: data?.conversations,
    kbRef: data?.kbArticles,
    notifRef: data?.supportNotifications,
    personById,
    plotById,
    leadById,
    ticketById,
    convById,
    articleByKey,
    queueList,
    openLeadsList,
    openTicketsList,
    unreadMessages,
    unreadNotifications,
  };
  return memo;
}

export const isOwner = () => data?.me?.role === "Owner";
export const isEmployee = () => data?.me?.role === "Employee";
export const isHr = () => data?.me?.role === "HR";
export const isManager = () => data?.me?.role === "Manager";

export const defaultPage = () =>
  isEmployee() || isHr() ? "Dashboard" : "Overview";

export const person = (id) => indexes().personById.get(id);

export const plot = (id) => indexes().plotById.get(id);

export const lead = (id) => indexes().leadById.get(id);

export const ticket = (id) => indexes().ticketById.get(id);

export const conversation = (id) => indexes().convById.get(id);

export const article = (id) => indexes().articleByKey.get(id);

export const labelPlot = (id) => plot(id)?.name || "General enquiry";

export const queue = () => indexes().queueList;

export const openLeads = () => indexes().openLeadsList;

export const canWork = (l) =>
  permission.owner ||
  (permission.manager && Boolean(l.assigneeId)) ||
  l.assigneeId === data.me.id;

export const activeNavGroups = () =>
  isEmployee()
    ? employeeNavGroups
    : isHr()
      ? hrNavGroups
      : isOwner()
        ? ownerNavGroups
        : navGroups;

export function accessiblePages() {
  if (isEmployee()) return employeePages.slice();
  if (isHr()) return hrPages.slice();
  if (isOwner()) return ownerPages.slice();
  return pages.slice();
}

export const plotOptions = () =>
  data.plots.map((p) => [p.id, p.name + " · " + p.code]);

export const openTickets = () => indexes().openTicketsList;

export const unreadMessageCount = () => indexes().unreadMessages;

export const unreadNotificationCount = () => indexes().unreadNotifications;
