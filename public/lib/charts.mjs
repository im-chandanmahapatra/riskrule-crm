/* Pure, CSP-safe SVG charts, circular progress rings, and date-range helpers.
   Uses SVG presentation attributes (never inline style="...") so style-src 'self' stays unbroken. */
import { safe as h, dayKey } from "./ui-model.mjs";

export function progressRing({
  value = 0,
  max = 0,
  label = "",
  sublabel = "",
  emptyText = "None assigned",
  tone = "accent",
  size = 96,
  stroke = 7.5,
}) {
  const safeMax = Math.max(0, Number(max) || 0);
  const safeVal = Math.max(0, Number(value) || 0);
  const isEmpty = safeMax === 0;
  const pct = isEmpty ? 0 : Math.min(100, Math.round((safeVal * 100) / safeMax));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = c.toFixed(2);
  const offset = (isEmpty ? c : c - (pct / 100) * c).toFixed(2);
  const half = size / 2;
  const ariaVal = isEmpty ? emptyText : `${pct}% (${safeVal} of ${safeMax})`;
  return `<div class="ring-card ring-tone-${h(isEmpty ? "neutral" : tone)}${isEmpty ? " ring-is-empty" : ""}">
    <div class="ring-visual">
      <svg class="progress-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${h(label || "Progress")}: ${h(ariaVal)}">
        <circle class="ring-track" cx="${half}" cy="${half}" r="${r.toFixed(2)}" stroke-width="${stroke}" fill="none"></circle>
        <circle class="ring-fill" cx="${half}" cy="${half}" r="${r.toFixed(2)}" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${dash}" stroke-dashoffset="${offset}" transform="rotate(-90 ${half} ${half})"></circle>
      </svg>
      <div class="ring-center">
        <strong>${isEmpty ? "—" : pct + "%"}</strong>
        <span>${isEmpty ? h(emptyText) : `${safeVal}/${safeMax}`}</span>
      </div>
    </div>
    ${label || sublabel ? `<div class="ring-meta"><strong>${h(label)}</strong>${sublabel ? `<small>${h(sublabel)}</small>` : ""}</div>` : ""}
  </div>`;
}

export function barGauge(label, value, max, tone = "accent", meta = "") {
  const pct = max > 0 ? Math.min(100, Math.round((value * 100) / max)) : 0;
  const width = Math.max(0, Math.min(100, pct));
  return `<div class="gauge-row">
    <div class="gauge-head"><span>${h(label)}</span><strong>${h(meta || String(value))}</strong></div>
    <svg class="gauge-svg" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
      <rect class="gauge-track" x="0" y="0" width="100" height="6" rx="3"></rect>
      <rect class="gauge-fill gauge-${h(tone)}" x="0" y="0" width="${width}" height="6" rx="3"></rect>
    </svg>
  </div>`;
}

export function trendColumns(items, label = "Trend") {
  if (!items || !items.length) return "";
  const maxVal = Math.max(1, ...items.map((x) => Number(x.value) || 0));
  const w = items.length * 40;
  const hChart = 96;
  const bars = items
    .map((item, i) => {
      const val = Math.max(0, Number(item.value) || 0);
      const barH = Math.max(4, Math.round((val / maxVal) * 54));
      const x = i * 40 + 10;
      const y = 72 - barH;
      return `<g>
        <rect class="trend-bar" x="${x}" y="${y}" width="20" height="${barH}" rx="4"></rect>
        <text class="trend-val" x="${x + 10}" y="${y - 5}" text-anchor="middle">${val}</text>
        <text class="trend-lbl" x="${x + 10}" y="89" text-anchor="middle">${h(item.label)}</text>
      </g>`;
    })
    .join("");
  return `<svg class="trend-svg" viewBox="0 0 ${w} ${hChart}" role="img" aria-label="${h(label)}">${bars}</svg>`;
}

export function dateRangeBounds(rangeKey, customFrom = "", customTo = "") {
  const todayStr = dayKey();
  const todayMs = Date.parse(todayStr + "T00:00:00Z");
  const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
  if (rangeKey === "today") return { from: todayStr, to: todayStr, label: "Today" };
  if (rangeKey === "yesterday") {
    const y = isoDay(todayMs - 86400000);
    return { from: y, to: y, label: "Yesterday" };
  }
  if (rangeKey === "7d")
    return { from: isoDay(todayMs - 6 * 86400000), to: todayStr, label: "Last 7 Days" };
  if (rangeKey === "30d")
    return { from: isoDay(todayMs - 29 * 86400000), to: todayStr, label: "Last 30 Days" };
  if (rangeKey === "month")
    return { from: todayStr.slice(0, 7) + "-01", to: todayStr, label: "This Month" };
  if (rangeKey === "custom") {
    const f = customFrom || isoDay(todayMs - 6 * 86400000);
    const t = customTo || todayStr;
    return { from: f <= t ? f : t, to: f <= t ? t : f, label: `${f} → ${t}` };
  }
  return { from: "", to: "", label: "All Time" };
}

export function inDateRange(isoTimestamp, bounds) {
  if (!bounds || (!bounds.from && !bounds.to)) return true;
  const d = String(isoTimestamp || "").slice(0, 10);
  if (!d) return false;
  if (bounds.from && d < bounds.from) return false;
  if (bounds.to && d > bounds.to) return false;
  return true;
}

export function attendanceDurationMinutes(att) {
  if (!att?.clockIn) return 0;
  const start = Date.parse(att.clockIn);
  const end = att.clockOut ? Date.parse(att.clockOut) : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;
  return Math.min(16 * 60, Math.max(1, Math.round((end - start) / 60000)));
}
