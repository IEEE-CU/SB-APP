import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createQueryClient } from "../../src/lib/queryClient.ts";
import { loadRecordForEdit } from "../../src/queries/editLoad.ts";

const client = createQueryClient({ retryDelay: () => 1 });
after(() => client.clear());

const rows = [
  { id: "1", title: "Alpha" },
  { id: "2", title: "Beta" },
];

function setup() {
  const calls = { list: 0, detail: [] };
  return {
    calls,
    opts: {
      client,
      resource: "events",
      scope: "t|s",
      listLimit: 100,
      fetchList: async () => {
        calls.list++;
        return { data: rows };
      },
      fetchDetail: async (id) => {
        calls.detail.push(id);
        return { data: rows.find((r) => r.id === id) ?? null };
      },
      match: (row, slug) => row.id === slug || row.title.toLowerCase() === slug,
    },
  };
}

test("resolves a title slug to its id and reads that record", async () => {
  client.clear();
  const { calls, opts } = setup();
  const out = await loadRecordForEdit({ ...opts, slug: "beta" });
  assert.equal(out.id, "2");
  assert.equal(out.record.title, "Beta");
  assert.deepEqual(calls.detail, ["2"]);
});

test("an unknown slug is used as the id; a missing record comes back null", async () => {
  client.clear();
  const { calls, opts } = setup();
  const out = await loadRecordForEdit({ ...opts, slug: "999" });
  assert.equal(out.id, "999");
  assert.equal(out.record, null);
  assert.deepEqual(calls.detail, ["999"]);
});

test("two loads at once share one request each (StrictMode double mount)", async () => {
  client.clear();
  const { calls, opts } = setup();
  await Promise.all([
    loadRecordForEdit({ ...opts, slug: "alpha" }),
    loadRecordForEdit({ ...opts, slug: "alpha" }),
  ]);
  assert.equal(calls.list, 1);
  assert.equal(calls.detail.length, 1);
});

test("the list comes from the cache next time, the record is always read fresh", async () => {
  client.clear();
  const { calls, opts } = setup();
  await loadRecordForEdit({ ...opts, slug: "alpha" });
  await loadRecordForEdit({ ...opts, slug: "alpha" });
  assert.equal(calls.list, 1);
  assert.equal(calls.detail.length, 2);
});

test("another scope never reads the first scope's list", async () => {
  client.clear();
  const { calls, opts } = setup();
  await loadRecordForEdit({ ...opts, slug: "alpha" });
  await loadRecordForEdit({ ...opts, scope: "other|s", slug: "alpha" });
  assert.equal(calls.list, 2);
});

test("a failed list read rejects so the page can show the error", async () => {
  client.clear();
  const { opts } = setup();
  const err = Object.assign(new Error("denied"), { response: { status: 403 } });
  await assert.rejects(
    loadRecordForEdit({
      ...opts,
      slug: "x",
      fetchList: async () => {
        throw err;
      },
    }),
    /denied/,
  );
});
