import { data, permission } from "./state.mjs";
import { pages } from "../lib/constants.mjs";

export const person = (id) => data.users.find((v) => v.id === id);

export const plot = (id) => data.plots.find((v) => v.id === id);

export const lead = (id) => data.leads.find((v) => v.id === id);

export const labelPlot = (id) => plot(id)?.name || "General enquiry";

export const queue = () => data.leads.filter((l) => !l.assigneeId && !l.private);

export const openLeads = () =>
  data.leads.filter((l) => !["Won", "Lost"].includes(l.stage));

export const canWork = (l) =>
  permission.owner ||
  (permission.manager && Boolean(l.assigneeId)) ||
  l.assigneeId === data.me.id;

export function accessiblePages() {
  return pages.filter(
    (p) =>
      (p !== "Team" || permission.staff || permission.manager) &&
      (p !== "Rentals" || permission.owner || permission.manager) &&
      (p !== "Lead Queue" || permission.assign),
  );
}

export const plotOptions = () =>
  data.plots.map((p) => [p.id, p.name + " · " + p.code]);

