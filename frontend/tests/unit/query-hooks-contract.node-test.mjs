import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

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
  "notifications",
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
      file === "messageCache.ts" ||
      file === "notificationCache.ts"
    )
      continue;
    const src = read(`../../src/queries/${file}`);
    // Hooks that write or listen have no read of their own.
    const hooks = src
      .split(/\nexport function /)
      .slice(1)
      .filter((h) => !/^use(Mark|Live)/.test(h));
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
// Checked on the syntax tree, so generic calls (taskService.create<TaskItem>(data)), calls split
// over several lines and calls nested in handlers are all seen.
// Allowed outside it: auth, channels, conversations/messages (live data, never cached by queries).
const WRITE_VERBS =
  /^(create|update|delete|remove|register|retire|restore|propose|approve|end|assign|invite)/;
const WRITE_SERVICES = new Set([
  "event",
  "project",
  "report",
  "announcement",
  "society",
  "user",
  "appointment",
  "calendar",
  "opportunity",
  "task",
  "board",
]);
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

function isWriteCall(node) {
  const callee = node.expression;
  if (!ts.isPropertyAccessExpression(callee)) return null;
  const method = callee.name.text;
  const target = callee.expression;
  if (ts.isIdentifier(target)) {
    if (target.text === "api" && /^(post|put|patch|delete)$/.test(method))
      return `api.${method}`;
    const m = /^(\w+)Service$/.exec(target.text);
    if (m && WRITE_SERVICES.has(m[1]) && WRITE_VERBS.test(method))
      return `${target.text}.${method}`;
  }
  return null;
}

// useTaskAction().run(fn) hands fn to a useWrite("tasks") (checked below), so a write inside it
// counts, but only where run really comes from that hook.
const TASK_RUNS = ["run", "runOnce"];
const taskRun = (name) =>
  new RegExp(`const \\{[^}]*\\b${name}\\b[^}]*\\} = useTaskAction\\(\\)`);

/** Writes found in a file, with whether each one sits inside a callback given to useWrite. */
function findWrites(source, fileName) {
  const sf = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found = [];
  const wrappers = [
    "useWrite",
    ...TASK_RUNS.filter((name) => taskRun(name).test(source)),
  ];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const name = isWriteCall(node);
      if (name) {
        let inside = false;
        for (let p = node.parent; p; p = p.parent) {
          if (
            ts.isCallExpression(p) &&
            ts.isIdentifier(p.expression) &&
            wrappers.includes(p.expression.text) &&
            // must be within an argument (the callback), not the callee
            p.arguments.some((a) => a.pos <= node.pos && node.end <= a.end)
          ) {
            inside = true;
            break;
          }
        }
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
        found.push({ name, line: line + 1, inside });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

test("the write detector sees generic, multi-line and nested calls", () => {
  const bad = `
    function A() {
      const go = () => taskService.create<TaskItem>(data);
      const go2 = async () => {
        await boardService.createCard(
          id,
          data,
        );
      };
    }`;
  assert.deepEqual(
    findWrites(bad, "a.tsx").map((w) => [w.name, w.inside]),
    [
      ["taskService.create", false],
      ["boardService.createCard", false],
    ],
  );
  const good = `
    function A() {
      const w = useWrite("tasks", (d: X) => taskService.create<TaskItem>(d));
      const v = useWrite("x", async (d) => { await api.post("/x", d); });
    }`;
  assert.deepEqual(
    findWrites(good, "b.tsx").map((w) => w.inside),
    [true, true],
  );
});

test("useTaskAction runs what it is given inside a useWrite for tasks", () => {
  const src = read("../../src/pages/tasks/taskUi.tsx");
  assert.match(src, /useWrite\("tasks", \(fn: .+\) => fn\(\)\)/);
  assert.match(src, /write\.mutateAsync\(fn\)/);
});

test("run counts as a write wrapper only when it comes from useTaskAction", () => {
  const inside = (source) => findWrites(source, "c.tsx").map((w) => w.inside);
  const call = "run(() => taskService.create(d));";
  assert.deepEqual(
    inside(`function A() { const { run, busy } = useTaskAction(); ${call} }`),
    [true],
  );
  assert.deepEqual(inside(`function A() { ${call} }`), [false]);
  assert.deepEqual(
    inside(
      `function A() { const { runOnce } = useTaskAction(); runOnce(() => taskService.create(d)); }`,
    ),
    [true],
  );
});

test("no page or component writes to a cached resource outside useWrite", () => {
  const files = [...walk("../../src/pages/"), ...walk("../../src/components/")];
  assert.ok(files.length > 20, "found the page files");
  let writes = 0;
  for (const file of files) {
    const key = file.replace("../../src/", "");
    if (NOT_CACHED.has(key)) continue;
    for (const w of findWrites(read(file), key)) {
      writes += 1;
      assert.ok(
        w.inside,
        `${key}:${w.line} writes outside useWrite: ${w.name}`,
      );
    }
  }
  assert.ok(writes > 5, "found the writes");
});
