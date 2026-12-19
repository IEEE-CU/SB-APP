"use strict";

/**
 * AUD-034: what spends the general rate-limit quota (signed-in requests: per account;
 * anonymous requests: per address, with a lower ceiling).
 *
 * The measurement behind this file: normal browsing is cheap (a login plus the dashboard is
 * ~10 requests in a production build, each further page 1-2), and the quota was only ever
 * exhausted by many test cases sharing one harness - and so one address and one in-memory
 * counter. These tests pin down the accounting that conclusion rests on, without changing any
 * threshold:
 *
 *   - every API request - health, anonymous, authenticated, unknown path, successful login -
 *     costs exactly 1;
 *   - a CORS preflight and Socket.IO transport traffic cost nothing, so realtime
 *     (re)connection never spends the API quota;
 *   - a signed-in request is counted against its account, not the shared address: two users on
 *     one address (a college network) do not spend each other's quota, and neither spends the
 *     anonymous quota of that address.
 *
 * Each measurement reads RateLimit-Remaining from /health before and after the action (the
 * read itself costs 1), with the same credentials as the bucket being measured. Needs a running harness: TEST_BASE_URL + TEST_READY_FILE.
 */

const { test, describe, before } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget } = require("./helpers/target");
const { createSession } = require("./helpers/session");
const { USERS, TEST_PASSWORD } = require("./helpers/fixtures");

const target = requireHarnessTarget();
const session = createSession(target);
const ORIGIN = "http://localhost:5173";
let tokenA;
let tokenB;

const remaining = async (token) => {
  const res = await fetch(
    `${target.baseUrl}/api/v1/health`,
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  );
  assert.equal(res.status, 200);
  return Number(res.headers.get("ratelimit-remaining"));
};

// Requests the action spent, excluding the two /health reads around it.
async function spent(action, token) {
  const before = await remaining(token);
  await action();
  const after = await remaining(token);
  return before - after - 1;
}

before(async () => {
  tokenA = await session.tokenFor("memberA");
  tokenB = await session.tokenFor("chairB");
});

describe("what costs one request", () => {
  test("health, anonymous and authenticated requests, and an unknown path", async () => {
    assert.equal(
      await spent(() => fetch(`${target.baseUrl}/api/v1/health`)),
      1,
    );
    assert.equal(
      await spent(() => fetch(`${target.baseUrl}/api/v1/channels`)),
      1,
      "anonymous 401",
    );
    assert.equal(
      await spent(
        () =>
          fetch(`${target.baseUrl}/api/v1/channels`, {
            headers: { Authorization: `Bearer ${tokenA}` },
          }),
        tokenA,
      ),
      1,
      "authenticated 200 (account bucket)",
    );
    assert.equal(
      await spent(() => fetch(`${target.baseUrl}/api/v1/no-such-route`)),
      1,
      "404",
    );
  });

  test("a successful login", async () => {
    const login = () =>
      fetch(`${target.baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: USERS.memberA.email,
          password: TEST_PASSWORD,
        }),
      });

    let status;
    const cost = await spent(async () => {
      status = (await login()).status;
    });

    assert.equal(status, 200);
    assert.equal(cost, 1);
  });
});

describe("what costs nothing", () => {
  test("a CORS preflight", async () => {
    let status;
    const cost = await spent(async () => {
      status = (
        await fetch(`${target.baseUrl}/api/v1/channels`, {
          method: "OPTIONS",
          headers: {
            Origin: ORIGIN,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
          },
        })
      ).status;
    });

    assert.ok([200, 204].includes(status), `${status}`);
    assert.equal(cost, 0);
  });

  test("Socket.IO transport requests (the realtime handshake and reconnects)", async () => {
    let status;
    const cost = await spent(async () => {
      for (let i = 0; i < 5; i += 1) {
        status = (
          await fetch(`${target.baseUrl}/socket.io/?EIO=4&transport=polling`)
        ).status;
      }
    });

    assert.equal(status, 200);
    assert.equal(cost, 0);
  });
});

describe("whose quota it is", () => {
  test("signed-in requests spend the account's counter, not the address's or another account's", async () => {
    const asA = () =>
      fetch(`${target.baseUrl}/api/v1/channels`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });

    const beforeAnon = await remaining();
    const beforeB = await remaining(tokenB);
    const costA = await spent(async () => {
      await asA();
      await asA();
      await asA();
    }, tokenA);
    const afterAnon = await remaining();
    const afterB = await remaining(tokenB);

    assert.equal(costA, 3, "account A spent 3");
    assert.equal(
      beforeAnon - afterAnon,
      1,
      "anonymous counter only paid for its own /health read",
    );
    assert.equal(
      beforeB - afterB,
      1,
      "account B only paid for its own /health read",
    );
  });
});
