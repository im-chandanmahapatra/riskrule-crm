/* Loaded by index.html on its own, before the rest of the app has downloaded.
   Applies the saved Light/Dark theme immediately (preventing white flash on reload),
   starts the workspace request straight away so data and code arrive in parallel,
   and flags a slow connection while the skeleton shows.
   No imports on purpose: it must run the moment it arrives. */
const THEME_KEY = "riskrule_theme";

export function currentTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {}
  return "light";
}

export function applyTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.theme = next;
  }
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {}
  return next;
}

applyTheme(currentTheme());

let pending = fetch("/api/state", { cache: "no-store", credentials: "same-origin" });
pending.catch(() => {}); // the app reports failures when it reads the result

const slowTimer = setTimeout(
  () => document.documentElement.classList.add("slow-boot"),
  10000,
);

/* Hands the early response to the app once; later calls fetch normally. */
export function takeBootState() {
  const response = pending;
  pending = null;
  return response;
}

/* Called when the first real screen replaces the skeleton. */
export function bootFinished() {
  clearTimeout(slowTimer);
  document.documentElement.classList.remove("slow-boot");
}
