import { safe as h } from "./ui-model.mjs";
import { dayKey } from "./ui-model.mjs";

export const initials = (name) =>
  (name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();

export const tones = {
  success: [
    "Approved",
    "Reserved",
    "Won",
    "Sold",
    "Confirmed",
    "Allocated",
    "Available",
    "Active",
    "Occupied",
    "Done",
    "Delivered",
    "Paid",
    "Resolved",
    "Closed",
    "On track",
    "Met",
    "Completed",
    "Low",
    "Present",
    "Remote",
    "Sent",
  ],
  warn: [
    "Pending",
    "Offer",
    "Proposal",
    "Demo scheduled",
    "Released",
    "In progress",
    "In Progress",
    "Waiting on Customer",
    "Awaiting delivery",
    "Today",
    "Due",
    "Partly paid",
    "Medium",
    "High",
    "At risk",
    "Busy",
    "In Call",
    "Important",
    "Late",
    "Half Day",
  ],
  danger: [
    "Lost",
    "Declined",
    "Rejected",
    "Absent",
    "Failed",
    "Inactive",
    "Overdue",
    "Mapping required",
    "Portal disconnected",
    "Site disconnected",
    "Reversed",
    "Urgent",
    "Escalated",
    "Breached",
  ],
  neutral: [
    "Withdrawn",
    "Vacant",
    "No active term",
    "Awaiting approval",
    "Upcoming",
    "Unscheduled",
    "Open",
    "Assigned",
    "Away",
    "Normal",
  ],
};

export const badge = (value) => {
  const tone =
    Object.keys(tones).find((k) => tones[k].includes(value)) || "info";
  return `<span class="badge ${tone}">${h(value)}</span>`;
};

export const date = (value) =>
  value
    ? String(value).slice(0, 10) === dayKey()
      ? "Today"
      : new Date(String(value).slice(0, 10) + "T12:00:00").toLocaleDateString(
          undefined,
          { day: "numeric", month: "short", year: "numeric" },
        )
    : "—";

export const dueState = (due) =>
  !due
    ? "Unscheduled"
    : due.slice(0, 10) < dayKey()
      ? "Overdue"
      : due.slice(0, 10) === dayKey()
        ? "Today"
        : "Upcoming";

export const moment = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

export const money = (value) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(value);

export const duration = (minutes) => {
  const m = Number(minutes) || 0;
  if (!m) return "—";
  if (m < 60) return m + "m";
  const hrs = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${hrs}h ${rem}m` : `${hrs}h`;
};

export const availabilityDot = (status) => {
  const cls =
    status === "Available"
      ? "online"
      : status === "Busy"
        ? "busy"
        : status === "In Call"
          ? "call"
          : "away";
  return `<span class="status-dot ${cls}" title="${h(status || "Available")}" aria-label="${h(status || "Available")}"></span>`;
};

export const fileSize = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  return (n / (1024 * 1024)).toFixed(1) + " MB";
};

