"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const { jwtSecretProblem } = require("../../src/utils/jwtSecret");
const {
  readCookie,
  credentialFrom,
  csrfOk,
} = require("../../src/utils/sessionCookie");

test("a JWT secret under 32 characters is refused, 32 is accepted", () => {
  assert.match(jwtSecretProblem("a".repeat(31)), /shorter than 32/);
  assert.equal(jwtSecretProblem("a".repeat(32)), null);
});

test("readCookie finds the named cookie and ignores malformed encodings", () => {
  assert.equal(
    readCookie("a=1; sb_session=tok%2Eabc; b=2", "sb_session"),
    "tok.abc",
  );
  assert.equal(readCookie("sb_session=%E0%A4%A", "sb_session"), null);
  assert.equal(readCookie(undefined, "sb_session"), null);
});

test("Bearer wins over the cookie, and only cookies need the CSRF header", () => {
  const both = {
    headers: { authorization: "Bearer abc", cookie: "sb_session=zzz" },
  };
  assert.deepEqual(credentialFrom(both), { token: "abc", viaCookie: false });
  const cookieOnly = { headers: { cookie: "sb_session=zzz" } };
  assert.deepEqual(credentialFrom(cookieOnly), {
    token: "zzz",
    viaCookie: true,
  });

  assert.equal(csrfOk({ method: "GET", headers: {} }), true);
  assert.equal(csrfOk({ method: "POST", headers: {} }), false);
  assert.equal(
    csrfOk({ method: "POST", headers: { "x-requested-with": "sb-app" } }),
    true,
  );
  assert.equal(
    csrfOk({ method: "DELETE", headers: { "x-requested-with": "other" } }),
    false,
  );
});

test("the login limiter locks one e-mail from one address after 10 failures, not others or other addresses", async () => {
  const {
    loginAccountIpLimiter,
    loginAccountGlobalLimiter,
  } = require("../../src/middleware/rateLimiter");
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.post(
    "/login",
    loginAccountIpLimiter,
    loginAccountGlobalLimiter,
    (req, res) => res.status(req.body.ok ? 200 : 401).json({}),
  );
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  const post = async (body, ip = "203.0.113.7") =>
    (
      await fetch(`http://127.0.0.1:${port}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
        body: JSON.stringify(body),
      })
    ).status;
  try {
    for (let i = 0; i < 10; i++) {
      assert.equal(
        await post({ email: "Victim@Example.test", ok: false }),
        401,
      );
    }
    // same account (case and spaces ignored) is now locked, even with a good password
    assert.equal(await post({ email: " victim@example.test ", ok: true }), 429);
    // the real owner, on another address, is not locked out by the attacker
    assert.equal(
      await post({ email: "victim@example.test", ok: true }, "198.51.100.9"),
      200,
    );
    // another account is unaffected
    assert.equal(await post({ email: "other@example.test", ok: false }), 401);
  } finally {
    server.close();
  }
});
