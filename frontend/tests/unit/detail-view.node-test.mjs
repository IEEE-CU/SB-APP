import { test } from "node:test";
import assert from "node:assert/strict";
import { detailView, resolveTargetId } from "../../src/queries/detailView.ts";

const q = (over = {}) => ({
  data: undefined,
  isLoading: false,
  isError: false,
  error: null,
  refetch: () => {},
  ...over,
});
const rows = [
  { id: "a1", title: "Alpha Night", slug: "alpha" },
  { id: "b2", title: "Beta" },
];
const list = (over = {}) => q({ data: { data: rows }, ...over });
const match = (r, s) => r.id === s || r.slug === s;

test("resolveTargetId: no slug, loading or failed list gives null", () => {
  assert.equal(resolveTargetId(undefined, list(), match), null);
  assert.equal(resolveTargetId("a1", list({ isLoading: true }), match), null);
  assert.equal(resolveTargetId("a1", list({ isError: true }), match), null);
});

test("resolveTargetId: matches by id or slug, falls back to the slug as an id", () => {
  assert.equal(resolveTargetId("alpha", list(), match), "a1");
  assert.equal(resolveTargetId("b2", list(), match), "b2");
  assert.equal(resolveTargetId("zzz", list(), match), "zzz");
  assert.equal(resolveTargetId("x", q({ data: undefined }), match), "x");
  assert.equal(resolveTargetId("x", q({ data: { data: [] } }), match), "x");
});

test("detailView: missing slug is not-found and never loading", () => {
  const v = detailView(undefined, list(), q(), "x");
  assert.equal(v.status, "not-found");
  assert.equal(v.loading, false);
  assert.equal(v.item, null);
});

test("detailView: loading while the list loads (detail query is disabled)", () => {
  const v = detailView("a", q({ isLoading: true }), q(), "x");
  assert.equal(v.loading, true);
  assert.equal(v.status, "ready");
});

test("detailView: loading while the detail loads", () => {
  assert.equal(
    detailView("a", list(), q({ isLoading: true }), "x").loading,
    true,
  );
});

test("detailView: ready item", () => {
  const item = { id: "a1" };
  const v = detailView("a", list(), q({ data: { data: item } }), "x");
  assert.equal(v.item, item);
  assert.equal(v.status, "ready");
  assert.equal(v.loading, false);
  assert.equal(v.error, null);
});

test("detailView: 200 with no record is not-found", () => {
  const v = detailView("a", list(), q({ data: { data: null } }), "x");
  assert.equal(v.status, "not-found");
  assert.equal(v.item, null);
});

test("detailView: 403 forbidden, 404 not-found, other error with message", () => {
  const e = (status, message) => ({ response: { status, data: { message } } });
  const f = detailView(
    "a",
    list(),
    q({ isError: true, error: e(403, "no") }),
    "x",
  );
  assert.equal(f.status, "forbidden");
  const n = detailView(
    "a",
    list(),
    q({ isError: true, error: e(404, "gone") }),
    "x",
  );
  assert.equal(n.status, "not-found");
  const s = detailView(
    "a",
    list(),
    q({ isError: true, error: e(500, "boom") }),
    "x",
  );
  assert.equal(s.status, "error");
  assert.equal(s.error, "boom");
  assert.equal(s.item, null);
});

test("detailView: a failed list reports its error even though detail is disabled", () => {
  const v = detailView(
    "a",
    q({ isError: true, error: { response: { status: 403 } } }),
    q(),
    "x",
  );
  assert.equal(v.status, "forbidden");
  assert.equal(v.loading, false);
});

test("detailView: error hides previously cached item (no stale record under an error)", () => {
  const v = detailView(
    "a",
    list(),
    q({
      isError: true,
      error: { response: { status: 500 } },
      data: { data: { id: "a1" } },
    }),
    "x",
  );
  assert.equal(v.item, null);
});

test("detailView: reload refetches both, but only the list when the list failed", () => {
  const calls = [];
  const mk = (name, over) => q({ refetch: () => calls.push(name), ...over });
  detailView(
    "a",
    mk("list", { data: { data: rows } }),
    mk("detail"),
    "x",
  ).reload();
  assert.deepEqual(calls.sort(), ["detail", "list"]);
  calls.length = 0;
  detailView(
    "a",
    mk("list", { isError: true, error: {} }),
    mk("detail"),
    "x",
  ).reload();
  assert.deepEqual(calls, ["list"]);
});
