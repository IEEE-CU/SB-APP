const test = require("node:test");
const assert = require("node:assert");
const express = require("express");
const cacheHeaders = require("../../src/middleware/cacheHeaders");

async function call(method) {
  const app = express();
  app.use(cacheHeaders);
  app.all("/x", (req, res) => res.json({ ok: 1 }));
  const server = app.listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/x`, {
      method,
    });
    return res.headers;
  } finally {
    server.close();
  }
}

test("GET is private, revalidated and varies by auth and unit", async () => {
  const h = await call("GET");
  assert.strictEqual(h.get("cache-control"), "private, no-cache");
  const vary = h.get("vary").toLowerCase();
  assert.ok(vary.includes("authorization") && vary.includes("x-unit-id"));
});

test("writes are never stored", async () => {
  const h = await call("POST");
  assert.strictEqual(h.get("cache-control"), "no-store");
});
