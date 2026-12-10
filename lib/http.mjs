import { createHash, randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";
import { extname, resolve, sep } from "node:path";
import { LRUCache } from "lru-cache";
import { fail } from "../validation.mjs";

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".glb": "model/gltf-binary",
  ".webp": "image/webp",
};
const compressible = new Set([".html", ".css", ".js", ".mjs", ".svg", ".json", ".webmanifest"]);

export function securityHeaders(res, { secure }) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  if (secure) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}

export const requestId = () => randomUUID().slice(0, 8);

const etagOf = (bytes) => '"' + createHash("sha1").update(bytes).digest("base64url") + '"';
const accepts = (req, encoding) => String(req.headers["accept-encoding"] || "").includes(encoding);
const BROTLI_OPTS = { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } };

export function compressBundle(bytes) {
  if (bytes.length <= 1024) return { raw: bytes, gzip: null, br: null };
  return {
    raw: bytes,
    gzip: gzipSync(bytes),
    br: brotliCompressSync(bytes, BROTLI_OPTS),
  };
}

/* Sends a body with optional gzip/Brotli and conditional-request support. */
export function sendBytes(req, res, status, bytes, headers, { compress = false, etag = false, precompressed = null } = {}) {
  const out = { ...headers };
  let body = bytes;
  if (etag) {
    out.ETag = typeof etag === "string" ? etag : etagOf(bytes);
    if (req.headers["if-none-match"] === out.ETag) {
      res.writeHead(304, out);
      return res.end();
    }
  }
  if (compress && bytes.length > 1024) {
    if (accepts(req, "br")) {
      body = precompressed?.br || brotliCompressSync(bytes, BROTLI_OPTS);
      out["Content-Encoding"] = "br";
      out.Vary = "Accept-Encoding";
    } else if (accepts(req, "gzip")) {
      body = precompressed?.gzip || gzipSync(bytes);
      out["Content-Encoding"] = "gzip";
      out.Vary = "Accept-Encoding";
    }
  }
  out["Content-Length"] = body.length;
  res.writeHead(status, out);
  res.end(req.method === "HEAD" ? undefined : body);
}

export function sendJson(req, res, status, payload, options = {}) {
  sendBytes(req, res, status, Buffer.from(JSON.stringify(payload)), {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  }, { compress: true, ...options });
}

/* Serves files from one directory. Paths are resolved and confined to the root,
   dotfiles and unknown extensions are refused, and unchanged files return 304. */
export function createStaticServer(root) {
  const base = resolve(root);
  const cache = new LRUCache({ max: 256 });
  return async function serve(req, res, pathname) {
    const name = pathname === "/" ? "/index.html" : pathname;
    let decoded;
    try {
      decoded = decodeURIComponent(name);
    } catch {
      fail("Page unavailable.", 404);
    }
    const file = resolve(base, "." + decoded);
    const ext = extname(file).toLowerCase();
    if (
      !file.startsWith(base + sep) ||
      decoded.split("/").some((part) => part.startsWith(".")) ||
      ext === ".map" ||
      !Object.hasOwn(mime, ext)
    )
      fail("Page unavailable.", 404);
    let info;
    try {
      info = await stat(file);
    } catch {
      fail("Page unavailable.", 404);
    }
    if (!info.isFile()) fail("Page unavailable.", 404);
    let entry = cache.get(file);
    if (!entry || entry.mtime !== info.mtimeMs) {
      const bytes = await readFile(file);
      const shouldCompress = compressible.has(ext) && bytes.length > 1024;
      entry = {
        mtime: info.mtimeMs,
        bytes,
        etag: etagOf(bytes),
        precompressed: shouldCompress ? compressBundle(bytes) : null,
      };
      cache.set(file, entry);
    }
    const immutable = ext === ".woff2" || decoded.startsWith("/chunks/");
    sendBytes(req, res, 200, entry.bytes, {
      "Content-Type": mime[ext],
      "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    }, { compress: compressible.has(ext), etag: entry.etag, precompressed: entry.precompressed });
  };
}

export async function rawBody(req, limit = 1024 * 1024) {
  if (!req.headers["content-type"]?.startsWith("application/json"))
    fail("JSON required.", 415);
  if (req.readableEnded && req.body !== undefined) {
    const buf = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === "string" ? req.body : JSON.stringify(req.body));
    if (buf.length > limit) fail("Request too large.", 413);
    return buf;
  }
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail("Request too large.", 413);
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

export function parseBody(bytes) {
  try {
    const obj = JSON.parse(bytes.toString());
    if (!obj || Array.isArray(obj) || typeof obj !== "object") throw Error();
    return obj;
  } catch {
    fail("Invalid JSON request.");
  }
}
