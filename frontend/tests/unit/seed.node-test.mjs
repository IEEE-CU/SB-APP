import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createQueryClient, queryKey } from "../../src/lib/queryClient.ts";
import {
  findCachedRow,
  seedBody,
  prefetchDetail,
} from "../../src/queries/seed.ts";
import { resolveTargetId } from "../../src/queries/detailView.ts";

const client = createQueryClient({ retryDelay: () => 1 });
after(() => client.clear());

const put = (scope, page, limit, rows) =>
  client.setQueryData(queryKey("events", scope, "list", page, limit), {
    data: rows,
  });

test("findCachedRow finds a row in any cached list page or size", () => {
  put("t|a", 1, 20, [{ id: "1", title: "One" }]);
  put("t|a", 2, 20, [{ id: "2", title: "Two" }]);
  put("t|a", 1, 100, [{ id: "3", title: "Three" }]);
  for (const id of ["1", "2", "3"]) {
    assert.equal(
      findCachedRow(client, "events", "t|a", (r) => r.id === id)?.id,
      id,
    );
  }
  assert.equal(
    findCachedRow(client, "events", "t|a", (r) => r.id === "9"),
    undefined,
  );
});

test("findCachedRow never returns a row cached under another society or login", () => {
  put("t|b", 1, 20, [{ id: "77", title: "Other society" }]);
  assert.equal(
    findCachedRow(client, "events", "t|a", (r) => r.id === "77"),
    undefined,
  );
  assert.equal(
    findCachedRow(client, "events", "u|a", (r) => r.id === "1"),
    undefined,
  );
  assert.equal(
    findCachedRow(client, "projects", "t|a", (r) => r.id === "1"),
    undefined,
  );
});

test("seedBody wraps a row as a detail body, nothing for no row", () => {
  assert.deepEqual(seedBody({ id: "1" }), { data: { id: "1" } });
  assert.equal(seedBody(undefined), undefined);
});

test("prefetchDetail caches the record under the detail key, once", async () => {
  let calls = 0;
  const fetchDetail = async (id) => {
    calls++;
    return { data: { id } };
  };
  await Promise.all([
    prefetchDetail(client, "events", "t|a", "5", fetchDetail),
    prefetchDetail(client, "events", "t|a", "5", fetchDetail),
  ]);
  await prefetchDetail(client, "events", "t|a", "5", fetchDetail);
  assert.equal(calls, 1);
  assert.deepEqual(
    client.getQueryData(queryKey("events", "t|a", "detail", "5")),
    { data: { id: "5" } },
  );
});

test("prefetchDetail swallows a failure and leaves nothing cached", async () => {
  await prefetchDetail(client, "events", "t|a", "6", async () => {
    throw new Error("boom");
  });
  assert.equal(
    client.getQueryData(queryKey("events", "t|a", "detail", "6")),
    undefined,
  );
  await prefetchDetail(client, "events", "t|a", undefined, async () => {
    throw new Error("unused");
  });
});

test("resolveTargetId: a cached row skips the list, otherwise as before", () => {
  const loading = {
    isLoading: true,
    isError: false,
    error: null,
    refetch() {},
  };
  const m = (r, s) => r.id === s;
  assert.equal(resolveTargetId("x", loading, m), null);
  assert.equal(resolveTargetId("x", loading, m, { id: "9" }), "9");
  assert.equal(resolveTargetId(undefined, loading, m, { id: "9" }), null);
  const loaded = {
    data: { data: [{ id: "a" }] },
    isLoading: false,
    isError: false,
    error: null,
    refetch() {},
  };
  assert.equal(resolveTargetId("a", loaded, m), "a");
  assert.equal(resolveTargetId("zzz", loaded, m), "zzz");
});
