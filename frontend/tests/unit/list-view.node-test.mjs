import { test } from "node:test";
import assert from "node:assert/strict";
import { listView } from "../../src/queries/listView.ts";

const q = (over = {}) => ({
  data: undefined,
  isLoading: false,
  isError: false,
  error: null,
  refetch: () => {},
  ...over,
});

test("loading query shows loading and no rows, with a single-page meta", () => {
  const v = listView(q({ isLoading: true }), 3, 20, "x");
  assert.equal(v.loading, true);
  assert.deepEqual(v.rows, []);
  assert.deepEqual(v.meta, {
    page: 3,
    limit: 20,
    totalItems: 0,
    totalPages: 1,
  });
  assert.equal(v.error, null);
});

test("server meta wins when present", () => {
  const meta = { page: 2, limit: 10, totalItems: 31, totalPages: 4 };
  const v = listView(q({ data: { data: [{ id: 1 }], meta } }), 2, 10, "x");
  assert.deepEqual(v.meta, meta);
  assert.equal(v.rows.length, 1);
});

test("missing meta falls back to the row count", () => {
  const v = listView(q({ data: { data: [1, 2, 3] } }), 1, 20, "x");
  assert.equal(v.meta.totalItems, 3);
});

test("null data array does not crash", () => {
  const v = listView(q({ data: { data: null } }), 1, 20, "x");
  assert.deepEqual(v.rows, []);
});

test("error shows the server message, else the fallback", () => {
  const withMsg = listView(
    q({
      isError: true,
      error: { response: { data: { message: "Forbidden here" } } },
    }),
    1,
    20,
    "fallback",
  );
  assert.equal(withMsg.error, "Forbidden here");
  const bare = listView(q({ isError: true, error: {} }), 1, 20, "fallback");
  assert.equal(bare.error, "fallback");
});

test("reload triggers a refetch", () => {
  let n = 0;
  const v = listView(q({ refetch: () => n++ }), 1, 20, "x");
  v.reload();
  assert.equal(n, 1);
});

test("a refresh that fails transiently keeps the rows and shows no error", () => {
  const data = { data: [{ id: "1" }] };
  for (const error of [new Error("offline"), { response: { status: 500 } }]) {
    const v = listView(q({ data, isError: true, error }), 1, 20, "x");
    assert.equal(v.error, null);
    assert.equal(v.rows.length, 1);
  }
});

test("a first load that fails, or a refresh that fails with 403/404, shows the error", () => {
  const data = { data: [{ id: "1" }] };
  assert.ok(
    listView(q({ isError: true, error: new Error("offline") }), 1, 20, "x")
      .error,
  );
  for (const status of [403, 404, 400]) {
    assert.ok(
      listView(
        q({ data, isError: true, error: { response: { status } } }),
        1,
        20,
        "x",
      ).error,
    );
  }
});
