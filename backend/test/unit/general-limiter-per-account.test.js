const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "limiter-test-secret";
process.env.RATE_LIMIT_ACCOUNT_MAX = "3";
process.env.RATE_LIMIT_ANON_MAX = "2";
const { generalLimiter } = require("../../src/middleware/rateLimiter");

// Runs one request through the limiter and returns the status it ended with.
const hit = (headers, ip) =>
  new Promise((resolve) => {
    const res = {
      setHeader() {},
      getHeader() {},
      set() {
        return this;
      },
      status(code) {
        this.code = code;
        return this;
      },
      json() {
        resolve(this.code);
      },
      send() {
        resolve(this.code);
      },
    };
    generalLimiter(
      { headers, ip, method: "GET", app: { get: () => false } },
      res,
      () => resolve(200),
    );
  });

test("signed-in users are limited per account, not per shared address", async () => {
  const a = {
    authorization: `Bearer ${jwt.sign({ id: "acct-a" }, process.env.JWT_SECRET)}`,
  };
  const b = {
    authorization: `Bearer ${jwt.sign({ id: "acct-b" }, process.env.JWT_SECRET)}`,
  };
  for (let i = 0; i < 3; i++) assert.equal(await hit(a, "10.0.0.1"), 200);
  assert.equal(
    await hit(a, "10.0.0.1"),
    429,
    "account A is over its allowance",
  );
  assert.equal(
    await hit(b, "10.0.0.1"),
    200,
    "account B on the same address is not affected",
  );
});

test("requests without a valid token are limited per IP, and a forged token does not pick a bucket", async () => {
  const forged = {
    authorization: `Bearer ${jwt.sign({ id: "x" }, "wrong-secret")}`,
  };
  assert.equal(await hit(forged, "10.0.0.2"), 200);
  assert.equal(await hit({}, "10.0.0.2"), 200);
  assert.equal(
    await hit(forged, "10.0.0.2"),
    429,
    "forged and missing tokens share the IP bucket",
  );
  assert.equal(await hit({}, "10.0.0.3"), 200, "another address is separate");
});
