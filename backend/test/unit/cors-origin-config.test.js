const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseFrontendOrigins,
  DEV_ORIGINS,
} = require("../../src/config/corsOrigin");

test("production without FRONTEND_URL is refused", () => {
  for (const raw of [undefined, "", "  ", ",,"]) {
    assert.throws(
      () => parseFrontendOrigins(raw, { production: true }),
      /FRONTEND_URL/,
    );
  }
});

test("development falls back to the localhost origins", () => {
  assert.deepEqual(parseFrontendOrigins(undefined), DEV_ORIGINS);
});

test("a configured value wins, with trailing slashes and spaces removed", () => {
  assert.deepEqual(
    parseFrontendOrigins(" https://a.org/ , https://b.org ", {
      production: true,
    }),
    ["https://a.org", "https://b.org"],
  );
});
