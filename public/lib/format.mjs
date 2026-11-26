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
    "Available",
    "Active",
    "Occupied",
    "Done",
    "Delivered",
    "Paid",
  ],
  warn: [
    "Pending",
    "Offer",
    "Released",
    "In progress",
    "Awaiting delivery",
    "Today",
    "Due",
    "Partly paid",
  ],
  danger: [
    "Lost",
    "Declined",
    "Inactive",
    "Overdue",
    "Mapping required",
    "Portal disconnected",
    "Reversed",
  ],
  neutral: [
    "Withdrawn",
    "Vacant",
    "Awaiting approval",
    "Upcoming",
    "Unscheduled",
    "Open",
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

