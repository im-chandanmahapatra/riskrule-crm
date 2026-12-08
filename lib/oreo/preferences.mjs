import { fail } from "../../validation.mjs";

export const defaults = Object.freeze({
  name: "Oreo",
  bodyMaterial: "champagne",
  eyeColour: "ice_blue",
  accent: "#89d8f3",
  accentIntensity: 1.25,
  accentGlow: true,
  size: "medium",
  scale: 1,
  personality: "friendly",
  intensity: "balanced",
  language: "English",
  corner: "right",
  visible: true,
  speechBubbles: true,
  autoHide: true,
  compact: false,
  idleActivities: true,
  cursorTracking: true,
  occasionalSmiling: true,
  playfulExpressions: true,
  greetings: true,
  reminders: true,
  celebrations: true,
  contextualAssistance: true,
  sleepInactivity: true,
  wakeAnimation: true,
  reducedMotion: false,
  focus: false,
  voice: false,
  voiceSpeed: 1,
  memory: false,
  history: true,
  timezone: "Asia/Kolkata",
  quietStart: "22:00",
  quietEnd: "08:00"
});

const enums = {
  bodyMaterial: ["champagne", "pearl_titanium", "graphite", "soft_lavender", "glacier_blue", "warm_sand"],
  eyeColour: ["ice_blue", "mint_green", "soft_violet", "amber", "rose", "frost_white"],
  personality: ["professional", "friendly", "playful", "balanced"],
  language: ["English", "Hindi", "Hinglish"],
  size: ["small", "medium", "large"],
  corner: ["left", "right"],
  intensity: ["off", "subtle", "balanced", "expressive"]
};

const allowedAccents = ["#89d8f3", "#19d4ff", "#a8b8ff", "#94d6bf", "#ffb86c", "#f48fb1", "#e2e8f0"];

export function validatePreferences(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("Invalid preferences.");
  const out = {};

  for (const [key, v] of Object.entries(value)) {
    if (!Object.hasOwn(defaults, key)) fail("Unknown preference.");
    if (enums[key]) {
      if (!enums[key].includes(v)) fail("Invalid preference.");
    } else if (typeof defaults[key] === "boolean") {
      if (typeof v !== "boolean") fail("Invalid preference.");
      if (key === "memory" && v) fail("Long-term memory is not enabled.");
    } else if (key === "name") {
      if (typeof v !== "string" || !v.trim() || v.length > 40 || /[\u0000-\u001f<>]/.test(v)) {
        fail("Choose a name of 1–40 characters.");
      }
    } else if (key === "accent") {
      if (typeof v !== "string" || !allowedAccents.includes(v.toLowerCase())) {
        fail("Choose an available accent.");
      }
    } else if (key === "accentIntensity") {
      if (!Number.isFinite(v) || v < 0.2 || v > 2.0) fail("Invalid accent intensity.");
    } else if (key === "scale") {
      if (!Number.isFinite(v) || v < 0.75 || v > 1.15) fail("Invalid character scale.");
    } else if (key === "voiceSpeed") {
      if (!Number.isFinite(v) || v < 0.75 || v > 1.5) fail("Invalid voice speed.");
    } else if (key === "timezone") {
      try {
        new Intl.DateTimeFormat("en", { timeZone: v }).format();
      } catch {
        fail("Invalid timezone.");
      }
      if (typeof v !== "string" || v.length > 60) fail("Invalid timezone.");
    } else if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)) {
      fail("Invalid quiet hour.");
    }

    out[key] = typeof v === "string" ? v.trim() : v;
  }
  return out;
}

export async function getPreferences(q, userId) {
  const [row] = await q("SELECT settings,version FROM companion_preferences WHERE user_id=?", userId);
  return {
    preferences: { ...defaults, ...(row ? JSON.parse(row.settings) : {}) },
    version: row?.version || 0
  };
}

export async function savePreferences(q, userId, input) {
  const next = validatePreferences(input.preferences);
  const current = await getPreferences(q, userId);
  if (input.version !== current.version) fail("Preferences changed. Reload and try again.", 409);
  const prefs = { ...current.preferences, ...next };
  await q(
    "INSERT INTO companion_preferences(user_id,settings,version,updated_at) VALUES(?,?,1,?) ON CONFLICT(user_id) DO UPDATE SET settings=excluded.settings,version=companion_preferences.version+1,updated_at=excluded.updated_at",
    userId,
    JSON.stringify(prefs),
    new Date().toISOString()
  );
  return { preferences: prefs, version: current.version + 1 };
}
