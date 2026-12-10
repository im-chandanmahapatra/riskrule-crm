import { build } from "esbuild";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const srcPublic = join(rootDir, "public");
const distPublic = join(rootDir, "dist", "public");

const COPY_EXTS = new Set([
  ".png",
  ".svg",
  ".ico",
  ".webp",
  ".woff2",
  ".json",
  ".webmanifest",
  ".glb",
  ".txt",
]);

async function copyStaticAssets(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      await copyStaticAssets(srcPath);
      continue;
    }
    const ext = extname(entry.name).toLowerCase();
    if (!COPY_EXTS.has(ext)) continue;
    const rel = relative(srcPublic, srcPath);
    const dest = join(distPublic, rel);
    await mkdir(join(dest, ".."), { recursive: true });
    await cp(srcPath, dest);
  }
}

await rm(distPublic, { recursive: true, force: true });
await mkdir(distPublic, { recursive: true });

const jsBuild = await build({
  entryPoints: {
    "core/boot": join(srcPublic, "core", "boot.mjs"),
    app: join(srcPublic, "app.js"),
    "oreo/boot": join(srcPublic, "oreo", "boot.mjs"),
  },
  outdir: distPublic,
  bundle: true,
  splitting: true,
  format: "esm",
  target: ["es2022"],
  minify: true,
  mangleQuoted: false,
  legalComments: "none",
  drop: ["console", "debugger"],
  sourcemap: false,
  metafile: true,
  chunkNames: "chunks/[hash]",
  entryNames: "[dir]/[name]",
  loader: { ".js": "js", ".mjs": "js" },
});

// Minify CSS entrypoints separately so URLs and structure remain unchanged.
for (const cssRel of ["styles.css", join("oreo", "oreo.css"), join("oreo", "customizer.css")]) {
  await build({
    entryPoints: [join(srcPublic, cssRel)],
    outfile: join(distPublic, cssRel),
    bundle: false,
    minify: true,
    legalComments: "none",
    sourcemap: false,
  });
}

await copyStaticAssets(srcPublic);

// Rewrite index.html to preload only static imports of core/boot and app.js (skipping lazy dialogs and Three.js/oreo).
const rawHtml = await readFile(join(srcPublic, "index.html"), "utf8");
const eagerOutputs = new Set();
const visitOutput = (outKey) => {
  if (eagerOutputs.has(outKey)) return;
  const meta = jsBuild.metafile.outputs[outKey];
  if (!meta) return;
  eagerOutputs.add(outKey);
  for (const imp of meta.imports || []) {
    if (imp.kind === "import-statement") visitOutput(imp.path);
  }
};
for (const outKey of Object.keys(jsBuild.metafile.outputs)) {
  const relOut = relative(distPublic, join(rootDir, outKey)).split(sep).join("/");
  if (relOut === "app.js" || relOut === "core/boot.js") visitOutput(outKey);
}
const chunkOutputs = [...eagerOutputs]
  .map((out) => "/" + relative(distPublic, join(rootDir, out)).split(sep).join("/"))
  .filter((p) => p.endsWith(".js"));

const preloadTags = chunkOutputs
  .sort()
  .map((href) => `    <link rel="modulepreload" href="${href}" />`)
  .join("\n");

let builtHtml = rawHtml
  .replace(/[ \t]*<link rel="modulepreload" href="[^"]+" \/>\r?\n?/g, "")
  .replace('src="/core/boot.mjs"', 'src="/core/boot.js"')
  .replace('src="/oreo/boot.mjs"', 'src="/oreo/boot.js"')
  .replace('src="/app.js"', 'src="/app.js"');

builtHtml = builtHtml.replace(
  "  </head>",
  `${preloadTags}\n  </head>`,
);

await writeFile(join(distPublic, "index.html"), builtHtml, "utf8");

// Stamp built service worker with deterministic build hash and pre-cacheable app-shell assets.
const swSrc = await readFile(join(srcPublic, "sw.js"), "utf8");
const precacheUrls = [
  "/",
  "/styles.css",
  "/core/boot.js",
  "/app.js",
  "/logo.png",
  "/favicon.ico",
  "/manifest.webmanifest",
  ...chunkOutputs.filter((p) => p.startsWith("/chunks/")),
].sort();
const swVersion = createHash("sha1").update(precacheUrls.join("|") + "|" + builtHtml).digest("hex").slice(0, 12);
const builtSw = swSrc
  .replace('const CACHE_NAME = "riskrule-crm-dev";', `const CACHE_NAME = "riskrule-crm-${swVersion}";`)
  .replace(/const PRECACHE_URLS = \[[\s\S]*?\];/, `const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};`);
await writeFile(join(distPublic, "sw.js"), builtSw, "utf8");

console.log(`Built hardened frontend to ${distPublic} (${Object.keys(jsBuild.metafile.outputs).length} JS outputs, 0 sourcemaps).`);
