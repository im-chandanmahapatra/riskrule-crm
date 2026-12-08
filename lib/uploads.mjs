import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve, basename, extname } from "node:path";
import { fail } from "../validation.mjs";

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIMES = new Map([
  ["image/png", [".png"]],
  ["image/jpeg", [".jpg", ".jpeg"]],
  ["image/webp", [".webp"]],
  ["application/pdf", [".pdf"]],
  ["text/csv", [".csv"]],
  ["text/plain", [".txt", ".log", ".csv"]],
]);

function verifyMagicBytes(mime, buf) {
  if (mime === "image/png") {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (mime === "image/jpeg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (mime === "application/pdf") {
    return buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF";
  }
  // text/csv & text/plain: reject NUL bytes (binary disguise)
  return !buf.includes(0);
}

export function sanitizeFilename(raw) {
  const clean = basename(String(raw || "file")).replace(/[^a-zA-Z0-9._ -]/g, "_").trim();
  return (clean || "attachment").slice(0, 120);
}

export function hasSupabaseStorage(env = process.env) {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY);
}

export async function uploadToSupabaseStorage(env, storageKey, buf, mimeType, fetchImpl = fetch) {
  const bucket = env.CRM_STORAGE_BUCKET || "crm-attachments";
  const url = `${env.SUPABASE_URL.replace(/\/$/, "")}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponent(storageKey)}`;
  const res = await fetchImpl(url, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`,
      apikey: env.SUPABASE_SECRET_KEY,
      "Content-Type": mimeType,
      "x-upsert": "false",
    },
    body: buf,
  });
  if (!res.ok) fail("Failed to store attachment in Supabase Storage.", 502);
  return { bucket, storageKey };
}

export async function readFromSupabaseStorage(env, storageKey, fetchImpl = fetch) {
  const bucket = env.CRM_STORAGE_BUCKET || "crm-attachments";
  const url = `${env.SUPABASE_URL.replace(/\/$/, "")}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${encodeURIComponent(storageKey)}`;
  const res = await fetchImpl(url, {
    method: "GET",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`,
      apikey: env.SUPABASE_SECRET_KEY,
    },
  });
  if (!res.ok) fail("Attachment unavailable in Supabase Storage.", 404);
  return Buffer.from(await res.arrayBuffer());
}

export async function createSupabaseSignedUrl(env, storageKey, expiresIn = 300, fetchImpl = fetch) {
  const bucket = env.CRM_STORAGE_BUCKET || "crm-attachments";
  const url = `${env.SUPABASE_URL.replace(/\/$/, "")}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${encodeURIComponent(storageKey)}`;
  const res = await fetchImpl(url, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`,
      apikey: env.SUPABASE_SECRET_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expiresIn }),
  });
  if (!res.ok) fail("Attachment unavailable in Supabase Storage.", 404);
  const data = await res.json();
  return `${env.SUPABASE_URL.replace(/\/$/, "")}/storage/v1${data.signedURL}`;
}

export function createUploadStore(location, env = process.env, dependencies = {}) {
  const memory = new Map();
  const fetchImpl = dependencies.fetch ?? fetch;
  const useSupabase = hasSupabaseStorage(env);
  const useMemory = !useSupabase && (!location || location === ":memory:" || /^postgres/i.test(location));
  const rootDir = useSupabase || useMemory
    ? null
    : resolve(env.CRM_UPLOAD_DIR || "data/uploads");
  if (rootDir) mkdirSync(rootDir, { recursive: true });

  return {
    provider: useSupabase ? "supabase" : useMemory ? "memory" : "local",
    async save({ filename, mimeType, base64 }) {
      const mime = String(mimeType || "").toLowerCase().trim();
      if (!ALLOWED_MIMES.has(mime)) {
        fail("Unsupported file type. Upload PNG, JPG, WEBP, PDF, CSV, or TXT.");
      }
      const cleanName = sanitizeFilename(filename);
      const ext = extname(cleanName).toLowerCase();
      if (ext && !ALLOWED_MIMES.get(mime).includes(ext)) {
        fail("File extension does not match the declared file type.");
      }
      const raw = String(base64 || "").replace(/^data:[^;]+;base64,/, "").trim();
      if (!raw) fail("File content is required.");
      const buf = Buffer.from(raw, "base64");
      if (!buf.length) fail("Uploaded file is empty.");
      if (buf.length > MAX_ATTACHMENT_BYTES) {
        fail("File exceeds the 5 MB upload limit.", 413);
      }
      if (!verifyMagicBytes(mime, buf)) {
        fail("File signature does not match the declared file type.");
      }
      const storageKey = randomUUID() + (ext || ALLOWED_MIMES.get(mime)[0]);
      let storageProvider = "local";
      if (useSupabase) {
        await uploadToSupabaseStorage(env, storageKey, buf, mime, fetchImpl);
        storageProvider = "supabase";
      } else if (useMemory) {
        memory.set(storageKey, buf);
      } else {
        writeFileSync(resolve(rootDir, storageKey), buf);
      }
      return {
        filename: cleanName,
        mimeType: mime,
        sizeBytes: buf.length,
        storageKey,
        storageProvider,
      };
    },
    async read(storageKey, storageProvider = "") {
      const safeKey = basename(String(storageKey || ""));
      if (!safeKey || safeKey !== storageKey) fail("Attachment unavailable.", 404);
      if ((storageProvider === "supabase" || useSupabase) && hasSupabaseStorage(env)) {
        return readFromSupabaseStorage(env, safeKey, fetchImpl);
      }
      if (useMemory) {
        const buf = memory.get(safeKey);
        if (!buf) fail("Attachment unavailable.", 404);
        return buf;
      }
      const full = resolve(rootDir, safeKey);
      if (!existsSync(full)) fail("Attachment unavailable.", 404);
      return readFileSync(full);
    },
  };
}
