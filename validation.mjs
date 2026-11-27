export const now = () => new Date().toISOString();
const dayFormatters = new Map();
let cachedDay = { second: 0, zone: "", value: "" };
/* Calendar date (YYYY-MM-DD) in the business time zone. Formatters are reused and the
   answer is cached for a second because this is called once per record in list views. */
export function today() {
  const zone = process.env.CRM_TIMEZONE || "Asia/Kolkata";
  const second = Math.floor(Date.now() / 1000);
  if (cachedDay.second === second && cachedDay.zone === zone) return cachedDay.value;
  let format = dayFormatters.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", { timeZone: zone });
    dayFormatters.set(zone, format);
  }
  cachedDay = { second, zone, value: format.format(new Date()) };
  return cachedDay.value;
}
export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
export const requireAccess = (allowed) => {
  if (!allowed) fail("You do not have permission for this action.", 403);
};
export function str(value, max = 250) {
  if (value == null) return "";
  if (typeof value !== "string" || value.length > max)
    fail("Invalid or oversized text field.");
  return value.trim();
}
export function required(value, label) {
  const v = str(value);
  if (!v) fail(label + " is required.");
  return v;
}
export function date(value) {
  if (!value) return "";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    fail("Enter a valid date.");
  return value;
}
export function email(value) {
  const v = str(value).toLowerCase();
  if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fail("Enter a valid email.");
  return v;
}
/* Comparable form of a phone number for duplicate checks: digits only, last ten kept, so
   "+91 98765 43210", "098765-43210" and WhatsApp's "919876543210" all match.
   Numbers with fewer than seven digits are too short to compare and return "". */
export function phoneKey(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length < 7 ? "" : digits.slice(-10);
}
export function price(value) {
  if (
    value == null ||
    value === "" ||
    !Number.isFinite(Number(value)) ||
    Number(value) < 0
  )
    fail("Enter a valid price.");
  return Number(value);
}
export const checkVersion = (row, version) => {
  if (row.version !== version)
    fail("This record changed. Refresh and try again.", 409);
};
