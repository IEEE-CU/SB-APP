const { test } = require("node:test");
const assert = require("node:assert/strict");

const Society = require("../../src/models/Society");

test("Society schema: type enum and defaults for type and isActive", () => {
  const typePath = Society.schema.path("type");
  assert.deepEqual(typePath.enumValues, [
    "SOCIETY",
    "COUNCIL",
    "CHAPTER",
    "AFFINITY_GROUP",
    "BRANCH",
  ]);
  assert.equal(typePath.defaultValue, "SOCIETY");

  const isActivePath = Society.schema.path("isActive");
  assert.equal(isActivePath.instance, "Boolean");
  assert.equal(isActivePath.defaultValue, true);
});

function loadRouterWithMocks({ findImpl, countImpl, findByIdAndUpdateImpl }) {
  const societyPath = require.resolve("../../src/models/Society");
  const txPath = require.resolve("../../src/models/Transaction");
  const termPath = require.resolve("../../src/models/SocietyTerm");
  const routerPath = require.resolve("../../src/routes/societies");

  delete require.cache[routerPath];

  require.cache[societyPath] = {
    id: societyPath,
    filename: societyPath,
    loaded: true,
    exports: {
      find:
        findImpl ||
        (() => ({
          sort: () => ({
            skip: () => ({ limit: () => ({ lean: async () => [] }) }),
          }),
        })),
      countDocuments: countImpl || (async () => 0),
      findByIdAndUpdate: findByIdAndUpdateImpl || (async () => null),
    },
  };
  require.cache[txPath] = {
    id: txPath,
    filename: txPath,
    loaded: true,
    exports: { aggregate: async () => [] },
  };
  require.cache[termPath] = {
    id: termPath,
    filename: termPath,
    loaded: true,
    exports: {},
  };

  const router = require("../../src/routes/societies");
  return router;
}

function getHandler(router, method, routePath) {
  const layer = router.stack.find(
    (l) =>
      l.route && l.route.path === routePath && l.route.methods[method] === true,
  );
  assert.ok(layer, `Route ${method.toUpperCase()} ${routePath} not found`);
  return layer.route.stack;
}

function mockRes() {
  const res = { statusCode: 200, body: null };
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

test("GET /societies filters inactive societies by default and allows includeInactive=true only for ADMIN", async () => {
  const filters = [];
  const router = loadRouterWithMocks({
    findImpl: (filter) => {
      filters.push(filter);
      return {
        sort: () => ({
          skip: () => ({
            limit: () => ({
              lean: async () => [],
            }),
          }),
        }),
      };
    },
    countImpl: async () => 0,
  });

  const stack = getHandler(router, "get", "/");
  const handler = stack[stack.length - 1].handle;

  // Non-admin with includeInactive=true still gets active-only filter
  await handler(
    { query: { includeInactive: "true" }, user: { isSuperAdmin: false } },
    mockRes(),
    (err) => {
      if (err) throw err;
    },
  );
  assert.deepEqual(filters[0], { isActive: { $ne: false } });

  // Admin without includeInactive gets active-only filter
  await handler(
    { query: {}, user: { isSuperAdmin: true } },
    mockRes(),
    (err) => {
      if (err) throw err;
    },
  );
  assert.deepEqual(filters[1], { isActive: { $ne: false } });

  // Admin with includeInactive=true gets all societies
  await handler(
    { query: { includeInactive: "true" }, user: { isSuperAdmin: true } },
    mockRes(),
    (err) => {
      if (err) throw err;
    },
  );
  assert.deepEqual(filters[2], {});
});

test("PATCH /societies/:id/retire and restore are adminOnly and soft-toggle isActive", async () => {
  const updates = [];
  const id = "507f1f77bcf86cd799439011";
  const router = loadRouterWithMocks({
    findByIdAndUpdateImpl: async (targetId, update) => {
      updates.push({ targetId, update });
      return { id: targetId, isActive: update.isActive };
    },
  });

  const retireStack = getHandler(router, "patch", "/:id/retire");
  assert.equal(
    retireStack.length,
    2,
    "retire route should have [adminOnly, handler]",
  );

  // Non-admin blocked by adminOnly
  const deniedRes = mockRes();
  let nextCalled = false;
  retireStack[0].handle({ user: { isSuperAdmin: false } }, deniedRes, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(deniedRes.statusCode, 403);

  // Admin retires
  const retireRes = mockRes();
  await retireStack[1].handle(
    { params: { id }, user: { isSuperAdmin: true } },
    retireRes,
    (err) => {
      if (err) throw err;
    },
  );
  assert.equal(retireRes.statusCode, 200);
  assert.deepEqual(updates[0], { targetId: id, update: { isActive: false } });

  // Admin restores
  const restoreStack = getHandler(router, "patch", "/:id/restore");
  assert.equal(
    restoreStack.length,
    2,
    "restore route should have [adminOnly, handler]",
  );
  const restoreRes = mockRes();
  await restoreStack[1].handle(
    { params: { id }, user: { isSuperAdmin: true } },
    restoreRes,
    (err) => {
      if (err) throw err;
    },
  );
  assert.equal(restoreRes.statusCode, 200);
  assert.deepEqual(updates[1], { targetId: id, update: { isActive: true } });
});
