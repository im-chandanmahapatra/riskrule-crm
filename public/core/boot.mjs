/* Loaded by index.html on its own, before the rest of the app has downloaded.
   It starts the workspace request straight away so data and code arrive in parallel
   instead of one after the other, and flags a slow connection while the skeleton shows.
   No imports on purpose: it must run the moment it arrives. */
let pending = fetch("/api/state", { cache: "no-store", credentials: "same-origin" });
pending.catch(() => {}); // the app reports failures when it reads the result

const slowTimer = setTimeout(
  () => document.documentElement.classList.add("slow-boot"),
  4000,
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
