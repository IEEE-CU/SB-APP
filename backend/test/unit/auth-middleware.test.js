const { test } = require("node:test");
const assert = require("node:assert/strict");
const { adminOnly, societyAccess } = require("../../src/middleware/auth");

function mockRes() {
  const res = {};
  res.statusCode = null;
  res.body = null;
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
}

test("adminOnly rejects unauthenticated requests with 401", () => {
  const req = {};
  const res = mockRes();
  let nextCalled = false;

  adminOnly(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test("adminOnly rejects non-super-admin users with 403", () => {
  const req = { user: { isSuperAdmin: false } };
  const res = mockRes();
  let nextCalled = false;

  adminOnly(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);
});

test("adminOnly calls next for a super admin", () => {
  const req = { user: { isSuperAdmin: true } };
  const res = mockRes();
  let nextCalled = false;

  adminOnly(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, null);
});

test("societyAccess rejects unauthenticated requests with 401", () => {
  const req = { params: {}, body: {}, query: {} };
  const res = mockRes();
  let nextCalled = false;

  societyAccess(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test("societyAccess always allows super admin through", () => {
  const req = {
    user: { isSuperAdmin: true },
    params: { societyId: "someone-elses-society" },
    body: {},
    query: {},
  };
  const res = mockRes();
  let nextCalled = false;

  societyAccess(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
});

test("societyAccess defaults body.societyId to the user's own society when unspecified", () => {
  const req = {
    user: { isSuperAdmin: false, societyId: "society-1" },
    params: {},
    body: {},
    query: {},
  };
  const res = mockRes();
  let nextCalled = false;

  societyAccess(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(req.body.societyId, "society-1");
});

test("societyAccess blocks a non-admin reaching into another society", () => {
  const req = {
    user: { isSuperAdmin: false, societyId: "society-1" },
    params: { societyId: "society-2" },
    body: {},
    query: {},
  };
  const res = mockRes();
  let nextCalled = false;

  societyAccess(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);
});

test("societyAccess allows a non-admin accessing their own society explicitly", () => {
  const req = {
    user: { isSuperAdmin: false, societyId: "society-1" },
    params: { societyId: "society-1" },
    body: {},
    query: {},
  };
  const res = mockRes();
  let nextCalled = false;

  societyAccess(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
});
