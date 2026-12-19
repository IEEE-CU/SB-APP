import test from "node:test";
import assert from "node:assert/strict";
import { withCache, clearApiCache } from "../../src/lib/apiCache.ts";

function setup() {
  clearApiCache();
  const calls = [];
  const adapter = withCache(async (config) => {
    calls.push(`${config.method ?? "get"} ${config.url}`);
    return { data: { n: calls.length }, status: 200, statusText: "OK", headers: {}, config };
  });
  const get = (url) => adapter({ method: "get", url, headers: {} });
  const write = (url) => adapter({ method: "post", url, headers: {} });
  return { calls, get, write };
}

test("a repeat read is served from the cache", async () => {
  const { calls, get } = setup();
  await get("/tasks");
  await get("/tasks");
  assert.equal(calls.length, 1);
});

test("a write to events drops events and calendar but keeps tasks", async () => {
  const { calls, get, write } = setup();
  await get("/events");
  await get("/calendar/unified");
  await get("/tasks");
  await write("/events");
  const before = calls.length;
  await get("/tasks");
  assert.equal(calls.length, before, "tasks stayed cached");
  await get("/events");
  await get("/calendar/unified");
  assert.equal(calls.length, before + 2, "events and calendar refetched");
});

test("a write to a resource not in the table empties everything", async () => {
  const { calls, get, write } = setup();
  await get("/tasks");
  await get("/societies");
  await write("/users/123");
  const before = calls.length;
  await get("/tasks");
  await get("/societies");
  assert.equal(calls.length, before + 2);
});

test("live data is never cached", async () => {
  const { calls, get } = setup();
  await get("/channels");
  await get("/channels");
  assert.equal(calls.length, 2);
});

test("a board write also drops cached calendar reads", async () => {
  const { calls, get, write } = setup();
  await get("/calendar/unified");
  await write("/boards/1/cards");
  const before = calls.length;
  await get("/calendar/unified");
  assert.equal(calls.length, before + 1);
});
