import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Source-level guards (hooks cannot be rendered here: no DOM test environment).
const read = (rel) =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const SERVICES = [
  "events",
  "projects",
  "reports",
  "announcements",
  "societies",
  "users",
  "appointments",
  "calendar",
  "opportunities",
  "tasks",
  "channels",
];

test("every read in a service accepts and forwards an abort signal", () => {
  for (const name of SERVICES) {
    const src = read(`../../src/services/${name}.ts`);
    // each `api.get(` call must have `signal` before the next `api.` call or end of file
    const parts = src.split(/api\.get/).slice(1);
    assert.ok(parts.length > 0, `${name}: no reads found`);
    for (const part of parts) {
      const call = part.split(/\n  \w+: /)[0];
      assert.match(
        call,
        /signal/,
        `${name}: a GET does not pass signal:\n${call}`,
      );
    }
  }
});

test("every query hook is scoped, gated on login and uses a signal", () => {
  const dir = new URL("../../src/queries/", import.meta.url);
  for (const file of readdirSync(dir)) {
    if (
      !file.endsWith(".ts") ||
      file === "useScope.ts" ||
      file === "useWrite.ts" ||
      file === "listView.ts" ||
      file === "detailView.ts" ||
      file === "optimistic.ts" ||
      file === "seed.ts" ||
      file === "useSeed.ts" ||
      file === "editLoad.ts" ||
      file === "me.ts" ||
      file === "messageCache.ts"
    )
      continue;
    const src = read(`../../src/queries/${file}`);
    const hooks = src.split(/\nexport function /).slice(1);
    for (const h of hooks) {
      const name = h.split("(")[0];
      assert.match(h, /useScope\(\)/, `${file}:${name} ignores scope`);
      assert.match(h, /queryKey\(\s*"/, `${file}:${name} has no scoped key`);
      assert.match(
        h,
        /queryKey\(\s*"[a-z-]+",\s*scope/,
        `${file}:${name} key lacks scope`,
      );
      assert.match(h, /enabled: enabled/, `${file}:${name} not gated on login`);
      assert.match(
        h,
        /\{ signal \}/,
        `${file}:${name} does not take the abort signal`,
      );
    }
  }
});

test("writes go through useWrite so cached reads are refreshed even on failure", () => {
  const src = read("../../src/queries/useWrite.ts");
  assert.match(src, /onSettled/);
  assert.match(src, /invalidateAfterWrite/);
});

// Pages that write to cached resources must do it inside useWrite, otherwise cached reads go stale.
// Allowed outside it: auth, channels, conversations/messages (live data, never cached by queries).
const WRITE_CALL =
  /(api\.(post|put|patch|delete)|\b(?:event|project|report|announcement|society|user|appointment|calendar|opportunity|task|board)Service\.(create|update|delete|remove|register|retire|restore|propose|approve|end|assign|invite)\w*)\(/;
const NOT_CACHED = new Set([
  "pages/auth/ChangePasswordPage.tsx",
  "pages/community/CommunityPage.tsx",
  "pages/channels/ChannelDetailPage.tsx",
]);

function walk(dir, base = dir) {
  const out = [];
  const root = fileURLToPath(new URL(dir, import.meta.url));
  for (const e of readdirSync(root, { withFileTypes: true })) {
    const rel = `${dir}${e.name}`;
    if (e.isDirectory()) out.push(...walk(`${rel}/`, base));
    else if (/\.tsx$/.test(e.name)) out.push(rel);
  }
  return out;
}

test("no page or component writes to a cached resource outside useWrite", () => {
  const files = [...walk("../../src/pages/"), ...walk("../../src/components/")];
  assert.ok(files.length > 20, "found the page files");
  for (const file of files) {
    const key = file.replace("../../src/", "");
    if (NOT_CACHED.has(key)) continue;
    const lines = read(file).split("\n");
    lines.forEach((line, i) => {
      if (!WRITE_CALL.test(line)) return;
      // the call must sit inside a useWrite(...) opened within the previous 25 lines
      const near = lines.slice(Math.max(0, i - 25), i + 1).join("\n");
      assert.match(
        near,
        /useWrite\(/,
        `${key}:${i + 1} writes outside useWrite: ${line.trim()}`,
      );
    });
  }
});
