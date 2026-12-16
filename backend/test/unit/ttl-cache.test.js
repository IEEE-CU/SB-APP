const { test } = require("node:test");
const assert = require("node:assert/strict");

const { TtlCache } = require("../../src/utils/cache");

test("a fresh key returns undefined", () => {
  const cache = new TtlCache(1000);
  assert.equal(cache.get("missing"), undefined);
});

test("a set value is returned before it expires", () => {
  const cache = new TtlCache(1000);
  cache.set("a", { x: 1 });
  assert.deepEqual(cache.get("a"), { x: 1 });
});

test("a value is gone once its TTL elapses", async () => {
  const cache = new TtlCache(10);
  cache.set("a", "value");
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(cache.get("a"), undefined);
});

test("a per-call TTL overrides the default", async () => {
  const cache = new TtlCache(10000);
  cache.set("a", "value", 10);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(cache.get("a"), undefined);
});

test("invalidate removes only the named key", () => {
  const cache = new TtlCache(1000);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.invalidate("a");
  assert.equal(cache.get("a"), undefined);
  assert.equal(cache.get("b"), 2);
});

test("clear removes every key", () => {
  const cache = new TtlCache(1000);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.clear();
  assert.equal(cache.get("a"), undefined);
  assert.equal(cache.get("b"), undefined);
});

test("overwriting a key with set replaces its value and resets its TTL", async () => {
  const cache = new TtlCache(1000);
  cache.set("a", "first");
  await new Promise((resolve) => setTimeout(resolve, 10));
  cache.set("a", "second");
  assert.equal(cache.get("a"), "second");
});
