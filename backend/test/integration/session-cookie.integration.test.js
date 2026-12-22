"use strict";

/**
 * Browser session hardening over HTTP and WebSocket:
 *   - login sets an httpOnly, SameSite=Strict cookie; the cookie authenticates API calls;
 *   - a cookie-authenticated unsafe request without the CSRF header is refused (a Bearer
 *     request is not, it is not ambient);
 *   - logout clears the cookie;
 *   - tokens signed with another algorithm or "none" are refused;
 *   - an administrator password reset forces a password change: everything else is refused
 *     until the user changes it, then the flag clears;
 *   - the socket handshake accepts the cookie, and refuses a foreign Origin.
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe, after } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const { requireHarnessTarget } = require("./helpers/target");
const { createSession } = require("./helpers/session");
const { createSocketTracker } = require("./helpers/socket-client");
const { TEST_PASSWORD, TEST_JWT_SECRET, USERS } = require("./helpers/fixtures");

const target = requireHarnessTarget();
const session = createSession(target);
const tracker = createSocketTracker();
after(() => tracker.closeAll());

const CSRF = { "x-requested-with": "sb-app" };

async function call(method, route, { token, cookie, headers = {}, body } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (cookie) h.Cookie = `sb_session=${cookie}`;
  if (body !== undefined) h["Content-Type"] = "application/json";
  const res = await fetch(`${target.baseUrl}/api/v1${route}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON */
  }
  return { status: res.status, json, text, res };
}

const loginRaw = (email, password) =>
  call("POST", "/auth/login", { body: { email, password } });
const cookieOf = (res) =>
  res.headers.getSetCookie().find((l) => l.startsWith("sb_session="));

describe("session cookie", () => {
  test("login sets an httpOnly SameSite=Strict cookie holding the token", async () => {
    const res = await loginRaw(USERS.chairA.email, TEST_PASSWORD);
    assert.equal(res.status, 200, res.text.slice(0, 160));
    const line = cookieOf(res.res);
    assert.ok(line, "no sb_session cookie");
    assert.match(line, /HttpOnly/i);
    assert.match(line, /SameSite=Strict/i);
    assert.match(line, /Path=\//);
    assert.ok(line.includes(encodeURIComponent(res.json.data.token)));
  });

  test("the cookie authenticates reads, and unsafe requests need the CSRF header", async () => {
    const { json } = await loginRaw(USERS.chairA.email, TEST_PASSWORD);
    const cookie = json.data.token;

    assert.equal((await call("GET", "/auth/me", { cookie })).status, 200);

    const blocked = await call("POST", "/auth/change-password", {
      cookie,
      body: { currentPassword: "x", newPassword: "y" },
    });
    assert.equal(blocked.status, 403);
    assert.match(blocked.json.message, /header/i);

    const allowed = await call("POST", "/auth/change-password", {
      cookie,
      headers: CSRF,
      body: { currentPassword: "wrong-password-value", newPassword: "y" },
    });
    assert.notEqual(allowed.status, 403, allowed.text.slice(0, 120));
  });

  test("a Bearer request needs no CSRF header", async () => {
    const token = await session.tokenFor("chairA");
    const res = await call("POST", "/auth/change-password", {
      token,
      body: { currentPassword: "wrong-password-value", newPassword: "y" },
    });
    assert.notEqual(res.status, 403, res.text.slice(0, 120));
  });

  test("login and logout from a browser origin need the app header", async () => {
    const origin = { Origin: "https://evil.example" };
    const login = await call("POST", "/auth/login", {
      headers: origin,
      body: { email: USERS.chairA.email, password: TEST_PASSWORD },
    });
    assert.equal(login.status, 403);
    assert.equal(cookieOf(login.res), undefined);
    const logout = await call("POST", "/auth/logout", { headers: origin });
    assert.equal(logout.status, 403);
    assert.equal(cookieOf(logout.res), undefined);
    const ok = await call("POST", "/auth/login", {
      headers: { ...origin, ...CSRF },
      body: { email: USERS.chairA.email, password: TEST_PASSWORD },
    });
    assert.equal(ok.status, 200);
  });

  test("logout clears the cookie", async () => {
    const res = await call("POST", "/auth/logout", { headers: CSRF });
    assert.equal(res.status, 200);
    const line = cookieOf(res.res);
    assert.ok(line, "no clearing cookie");
    assert.match(line, /sb_session=;/);
    assert.match(line, /Expires=Thu, 01 Jan 1970/i);
  });
});

describe("token algorithm is pinned", () => {
  test("HS384 and unsigned tokens for a real user are refused", async () => {
    const me = await call("GET", "/auth/me", {
      token: await session.tokenFor("chairA"),
    });
    const id = me.json.user.id;
    assert.ok(id, me.text.slice(0, 160));
    const good = jwt.sign({ id }, TEST_JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
    const wrongAlg = jwt.sign({ id }, TEST_JWT_SECRET, {
      algorithm: "HS384",
      expiresIn: "1h",
    });
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${Buffer.from(
      JSON.stringify({ id }),
    ).toString("base64url")}.`;

    assert.equal((await call("GET", "/auth/me", { token: good })).status, 200);
    assert.equal(
      (await call("GET", "/auth/me", { token: wrongAlg })).status,
      401,
    );
    assert.equal((await call("GET", "/auth/me", { token: none })).status, 401);
  });
});

describe("forced password change after an administrator reset", () => {
  const NEW_PASSWORD = "reset-by-admin-0123456789";
  const FINAL_PASSWORD = "chosen-by-user-0123456789";

  test("blocks everything but change-password until the user chooses a new password", async () => {
    const email = `must-change-${Date.now()}@integration.test`;
    const created = await target.registerAccount({
      name: "Must Change",
      email,
      password: "initial-password-0123456789",
    });
    const made = await created.json();
    assert.equal(created.status, 201, JSON.stringify(made).slice(0, 160));
    const id = made.data.user.id;

    const reset = await call("POST", `/users/${id}/reset-password`, {
      token: await session.tokenFor("admin"),
      body: { newPassword: NEW_PASSWORD },
    });
    assert.equal(reset.status, 200, reset.text.slice(0, 160));

    const login = await loginRaw(email, NEW_PASSWORD);
    assert.equal(login.status, 200);
    assert.equal(login.json.data.mustChangePassword, true);
    const token = login.json.data.token;

    const blocked = await call("GET", "/events", { token });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.json.code, "PASSWORD_CHANGE_REQUIRED");
    assert.equal((await call("GET", "/auth/me", { token })).status, 200);

    // Real time is closed too, for the token and for the cookie.
    const viaToken = await tracker.connect(target.baseUrl, { token });
    assert.equal(viaToken.ok, false, "socket accepted a pending-change token");
    const viaCookie = await tracker.connect(target.baseUrl, {
      extraHeaders: { Cookie: `sb_session=${token}` },
    });
    assert.equal(
      viaCookie.ok,
      false,
      "socket accepted a pending-change cookie",
    );

    const changed = await call("POST", "/auth/change-password", {
      token,
      body: { currentPassword: NEW_PASSWORD, newPassword: FINAL_PASSWORD },
    });
    assert.equal(changed.status, 200, changed.text.slice(0, 160));

    const again = await loginRaw(email, FINAL_PASSWORD);
    assert.equal(again.json.data.mustChangePassword, false);
    const reconnect = await tracker.connect(target.baseUrl, {
      token: again.json.data.token,
    });
    assert.equal(reconnect.ok, true, reconnect.error);
    assert.notEqual(
      (await call("GET", "/events", { token: again.json.data.token })).status,
      403,
    );
  });

  test("a normal login is not flagged", async () => {
    const res = await loginRaw(USERS.memberA.email, TEST_PASSWORD);
    assert.equal(res.json.data.mustChangePassword, false);
  });
});

describe("socket handshake", () => {
  test("accepts the session cookie", async () => {
    const { json } = await loginRaw(USERS.chairA.email, TEST_PASSWORD);
    const result = await tracker.connect(target.baseUrl, {
      extraHeaders: { Cookie: `sb_session=${json.data.token}` },
    });
    assert.equal(result.ok, true, result.error);
  });

  test("refuses a foreign Origin even with a valid token", async () => {
    const result = await tracker.connect(target.baseUrl, {
      token: await session.tokenFor("chairA"),
      extraHeaders: { Origin: "https://evil.example" },
    });
    assert.equal(result.ok, false);
  });
});
