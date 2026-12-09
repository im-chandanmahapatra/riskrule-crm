import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";

/* Layering rules for the browser code. A layer may import only from the layers listed for it.
   Keeping this one-directional is what keeps modules reusable and the codebase easy to change. */
const publicRoot = resolve("public");
const allowed = {
  oreo: ["oreo", "vendor", "lib"],
  vendor: ["vendor"],
  lib: ["lib"],
  core: ["lib", "core"],
  views: ["lib", "core", "views"],
  dialogs: ["lib", "core", "views", "dialogs"],
  "": ["lib", "core", "views", "dialogs"], // app.js, the composition root
};
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const files = walk(publicRoot).filter((f) => /\.m?js$/.test(f));
const layerOf = (file) => {
  const first = relative(publicRoot, file).split(sep);
  return first.length === 1 ? "" : first[0];
};
const importsOf = (file) =>
  [...readFileSync(file, "utf8").matchAll(/^import\s[^;]*?from\s+"([^"]+)";?/gms)]
    .map((m) => m[1])
    .filter((spec) => spec.startsWith("."))
    .map((spec) => resolve(dirname(file), spec));

test("every relative import resolves to a file", () => {
  const total = files.reduce((n, f) => n + importsOf(f).length, 0);
  assert.ok(files.length > 20 && total > 60, `scanner found only ${files.length} files / ${total} imports`);
  for (const file of files)
    for (const target of importsOf(file))
      assert.ok(existsSync(target), `${relative(publicRoot, file)} imports missing ${relative(publicRoot, target)}`);
});

test("browser modules respect the layer rules", () => {
  for (const file of files) {
    const from = layerOf(file);
    assert.ok(from in allowed, "unexpected folder: " + from);
    for (const target of importsOf(file)) {
      const to = layerOf(target);
      assert.ok(
        allowed[from].includes(to),
        `${relative(publicRoot, file)} (${from || "root"}) must not import ${relative(publicRoot, target)} (${to || "root"})`,
      );
    }
  }
});

test("browser modules contain no import cycles", () => {
  const graph = new Map(files.map((f) => [f, importsOf(f)]));
  const state = new Map();
  const stack = [];
  const visit = (file) => {
    if (state.get(file) === "done") return;
    if (state.get(file) === "active") {
      const loop = [...stack.slice(stack.indexOf(file)), file].map((f) => relative(publicRoot, f));
      assert.fail("import cycle: " + loop.join(" -> "));
    }
    state.set(file, "active");
    stack.push(file);
    for (const next of graph.get(file) || []) visit(next);
    stack.pop();
    state.set(file, "done");
  };
  for (const file of files) visit(file);
});

test("pure helpers stay free of the DOM and shared state", () => {
  for (const file of files.filter((f) => layerOf(f) === "lib")) {
    const code = readFileSync(file, "utf8");
    // download() is the one deliberate DOM helper and lives in core/, not lib/.
    assert.ok(!/\bdocument\./.test(code), relative(publicRoot, file) + " touches the DOM");
    assert.ok(!/\bwindow\./.test(code), relative(publicRoot, file) + " touches window");
  }
});

test("server modules do not import browser code", () => {
  for (const file of ["server.mjs", "crm.mjs", "operations.mjs", "support.mjs", "tickets.mjs", "messaging.mjs", "assistant.mjs", "hr.mjs", "owner.mjs", "riskrule-webhook.mjs", "store.mjs"]) {
    const code = readFileSync(file, "utf8");
    assert.ok(!/from\s+"\.\/public\//.test(code), file + " imports browser code");
  }
});

test("every relative named import resolves to an export in the target file", () => {
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/^import\s*\{([^}]+)\}\s*from\s*"([^"]+)";?/gms)) {
      if (!m[2].startsWith(".")) continue;
      const target = resolve(dirname(file), m[2]);
      const targetSrc = readFileSync(target, "utf8");
      const names = m[1]
        .split(",")
        .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
        .filter(Boolean);
      for (const name of names) {
        const exported =
          new RegExp(`export\\s+(?:async\\s+)?(?:function|const|let|var|class)\\s+${name}\\b`).test(targetSrc) ||
          new RegExp(`export\\s*\\{[^}]*\\b${name}\\b`).test(targetSrc);
        assert.ok(exported, `${relative(publicRoot, file)} imports missing export "${name}" from ${relative(publicRoot, target)}`);
      }
    }
  }
});

test("every source file parses, including the browser entry point no test imports", () => {
  const sources = [
    ...files,
    ...readdirSync(".").filter((f) => /\.mjs$/.test(f)).map((f) => resolve(f)),
    ...walk(resolve("lib")),
    ...walk(resolve("scripts")),
  ];
  assert.ok(sources.some((f) => f.endsWith("app.js")));
  for (const file of sources) {
    const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    assert.equal(result.status, 0, relative(".", file) + "\n" + result.stderr);
  }
});

test("index.html preloads every module the app needs, so they download in parallel", () => {
  const html = readFileSync(join(publicRoot, "index.html"), "utf8");
  const listed = new Set(
    [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]),
  );
  const graph = new Set();
  const visit = (file) => {
    if (graph.has(file)) return;
    graph.add(file);
    importsOf(file).forEach(visit);
  };
  visit(join(publicRoot, "app.js"));
  visit(join(publicRoot, "core", "boot.mjs"));
  for (const file of graph) {
    const url = "/" + relative(publicRoot, file).split(sep).join("/");
    assert.ok(listed.has(url), `index.html is missing <link rel="modulepreload" href="${url}">`);
  }
  for (const url of listed)
    assert.ok(existsSync(join(publicRoot, url)), "index.html preloads missing " + url);
});

test("the loading skeleton in index.html matches the one the app shows after sign-in", async () => {
  const { skeletonShell } = await import("../public/lib/html.mjs");
  const html = readFileSync(join(publicRoot, "index.html"), "utf8");
  assert.ok(html.includes(skeletonShell()), "regenerate the #app skeleton in index.html from skeletonShell()");
});
