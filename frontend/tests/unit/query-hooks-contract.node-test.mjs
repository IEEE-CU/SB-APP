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
      file === "optimistic.ts"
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
