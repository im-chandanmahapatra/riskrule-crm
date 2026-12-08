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

export const isOwner = () => data?.me?.role === "Owner";
export const isEmployee = () => data?.me?.role === "Employee";
export const isHr = () => data?.me?.role === "HR";
export const isManager = () => data?.me?.role === "Manager";

export const defaultPage = () =>
  isEmployee() || isHr() ? "Dashboard" : "Overview";

export const person = (id) =>
  (data.teamDirectory || data.users || []).find((v) => v.id === id) ||
  (data.users || []).find((v) => v.id === id);

export const plot = (id) => data.plots.find((v) => v.id === id);

export const lead = (id) => data.leads.find((v) => v.id === id);

export const ticket = (id) => (data.tickets || []).find((v) => v.id === id);

export const conversation = (id) =>
  (data.conversations || []).find((v) => v.id === id);

export const article = (id) =>
  (data.kbArticles || []).find((v) => v.id === id || v.slug === id);

export const labelPlot = (id) => plot(id)?.name || "General enquiry";

export const queue = () => data.leads.filter((l) => !l.assigneeId && !l.private && !l.archivedAt);

export const openLeads = () =>
  data.leads.filter((l) => !["Won", "Lost"].includes(l.stage) && !l.archivedAt);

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

export const openTickets = () =>
  (data.tickets || []).filter((t) => !["Resolved", "Closed"].includes(t.status));

export const unreadMessageCount = () =>
  (data.conversations || []).reduce((sum, c) => sum + (c.unreadCount || 0), 0);

export const unreadNotificationCount = () =>
  (data.supportNotifications || []).filter((n) => !n.read).length;
