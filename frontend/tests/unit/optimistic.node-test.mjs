import test, { after } from "node:test";
import assert from "node:assert/strict";
import { QueryObserver } from "@tanstack/react-query";
import { createQueryClient, queryKey } from "../../src/lib/queryClient.ts";
import {
  patchRows,
  patchById,
  removeById,
  reinsert,
} from "../../src/queries/optimistic.ts";

const made = [];
const mk = () => {
  const c = createQueryClient({ retryDelay: () => 1 });
  made.push(c);
  return c;
};
after(() => made.forEach((c) => c.clear()));
const key = queryKey("tasks", "s", "list", "soc");
const rows = () => [
  { id: "1", status: "A" },
  { id: "2", status: "A" },
  { id: "3", status: "A" },
];

test("patchRows edits the cached list", async () => {
  const c = mk();
  c.setQueryData(key, rows());
  await patchRows(c, key, patchById("2", { status: "B" }));
  assert.deepEqual(
    c.getQueryData(key).map((r) => r.status),
    ["A", "B", "A"],
  );
});

test("patchRows leaves a missing cache entry missing", async () => {
  const c = mk();
  await patchRows(c, key, removeById("1"));
  assert.equal(c.getQueryData(key), undefined);
});

test("unknown id patches and removals change nothing", async () => {
  const c = mk();
  c.setQueryData(key, rows());
  await patchRows(c, key, patchById("nope", { status: "B" }));
  await patchRows(c, key, removeById("nope"));
  assert.equal(c.getQueryData(key).length, 3);
  assert.ok(c.getQueryData(key).every((r) => r.status === "A"));
});

test("reinsert restores position, once, and clamps when the list shrank", () => {
  const row = { id: "2", status: "A" };
  const without = removeById("2")(rows());
  assert.deepEqual(
    reinsert(row, 1)(without).map((r) => r.id),
    ["1", "2", "3"],
  );
  assert.equal(reinsert(row, 1)(rows()).length, 3);
  assert.deepEqual(
    reinsert(row, 9)([{ id: "1" }]).map((r) => r.id),
    ["1", "2"],
  );
  assert.deepEqual(
    reinsert(row, 0)([]).map((r) => r.id),
    ["2"],
  );
});

test("a failed delete's revert does not undo a different row's edit", async () => {
  const c = mk();
  c.setQueryData(key, rows());
  const row = rows()[0];
  await patchRows(c, key, removeById("1"));
  await patchRows(c, key, patchById("3", { status: "B" }));
  await patchRows(c, key, reinsert(row, 0));
  assert.deepEqual(
    c.getQueryData(key).map((r) => `${r.id}${r.status}`),
    ["1A", "2A", "3B"],
  );
});

test("an in-flight read started before the edit cannot overwrite it", async () => {
  const c = mk();
  let release;
  const gate = new Promise((r) => (release = r));
  let calls = 0;
  const observer = new QueryObserver(c, {
    queryKey: key,
    queryFn: async ({ signal }) => {
      calls++;
      if (calls === 1) {
        await new Promise((res) => {
          gate.then(res);
          signal.addEventListener("abort", res);
        });
        if (signal.aborted) throw new Error("aborted");
        return rows(); // pre-edit server answer
      }
      return rows();
    },
  });
  c.setQueryData(key, rows());
  const stop = observer.subscribe(() => {});
  void c.invalidateQueries({ queryKey: key }); // starts call 1 (blocked)
  await new Promise((r) => setTimeout(r, 5));
  const pending = patchRows(c, key, patchById("1", { status: "B" }));
  release();
  await pending;
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(c.getQueryData(key)[0].status, "B");
  stop();
});
