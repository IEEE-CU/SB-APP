const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Prisma } = require("@prisma/client");
const { isValidId } = require("../../src/db/ids");
const { toApi, toNumber } = require("../../src/db/serialize");

test("isValidId accepts UUIDs and rejects everything else", () => {
  assert.equal(isValidId("0b6a0d4e-6c1a-4f55-9a52-2f7a3b9d1c11"), true);
  assert.equal(
    isValidId("0B6A0D4E-6C1A-4F55-9A52-2F7A3B9D1C11"),
    false,
    "uppercase has a second spelling",
  );
  for (const bad of [
    "",
    "123",
    "507f1f77bcf86cd799439011", // an old Mongo ObjectId
    "0b6a0d4e-6c1a-4f55-9a52-2f7a3b9d1c1", // one char short
    "0b6a0d4e-6c1a-4f55-9a52-2f7a3b9d1c11'; DROP TABLE users;--",
    null,
    undefined,
    42,
    {},
    ["0b6a0d4e-6c1a-4f55-9a52-2f7a3b9d1c11"],
  ]) {
    assert.equal(isValidId(bad), false, String(bad));
  }
});

test("toNumber converts Decimal and keeps nullish values", () => {
  assert.equal(toNumber(new Prisma.Decimal("1234.50")), 1234.5);
  assert.equal(toNumber(null), null);
  assert.equal(toNumber(undefined), undefined);
  assert.equal(toNumber(7), 7);
});

test("toApi converts nested Decimals, keeps Dates and drops private fields", () => {
  const when = new Date("2026-01-01T00:00:00Z");
  const out = toApi({
    id: "x",
    amount: new Prisma.Decimal("10.25"),
    password: "hash",
    passwordChangedAt: when,
    createdAt: when,
    items: [{ total: new Prisma.Decimal("1.1") }],
  });
  assert.equal(out.amount, 10.25);
  assert.equal(out.items[0].total, 1.1);
  assert.equal(out.createdAt, when);
  assert.equal("password" in out, false);
  assert.equal("passwordChangedAt" in out, false);
});

test("parseDatabaseUrl rejects query parameters that redirect the connection", () => {
  const { parseDatabaseUrl } = require("../../src/utils/dbSafety");
  assert.throws(
    () =>
      parseDatabaseUrl(
        "postgresql://u:p@localhost:5432/sbapp_test?host=prod.example.com",
      ),
    /MALFORMED|query|host/i,
  );
  assert.throws(
    () =>
      parseDatabaseUrl(
        "postgresql://u:p@localhost:5432/sbapp_test?DBNAME=prod",
      ),
    /MALFORMED|query|dbname/i,
  );
  assert.doesNotThrow(() =>
    parseDatabaseUrl(
      "postgresql://u:p@localhost:5432/sbapp_test?schema=public",
    ),
  );
});
