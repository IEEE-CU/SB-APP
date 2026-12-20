const { test } = require("node:test");
const assert = require("node:assert/strict");
const { normalizeWrite, ValidationError } = require("../../src/db/validation");

const create = (model, data) => normalizeWrite(model, data, { isCreate: true });
const update = (model, data) =>
  normalizeWrite(model, data, { isCreate: false });

test("email is trimmed and lowercased, name is trimmed", () => {
  const out = create("User", { email: "  Ada@Example.COM ", name: "  Ada " });
  assert.equal(out.email, "ada@example.com");
  assert.equal(out.name, "Ada");
});

test("required strings reject empty and whitespace-only values on create", () => {
  for (const name of ["", "   ", undefined, null, 5]) {
    assert.throws(
      () => create("User", { email: "a@b.co", name }),
      (e) => e instanceof ValidationError && e.errors[0].includes("`name`"),
    );
  }
});

test("an update only checks the fields it actually writes", () => {
  assert.doesNotThrow(() => update("User", { avatarUrl: "" }));
  assert.throws(() => update("User", { name: " " }), ValidationError);
});

test("asset URLs: http(s), site paths and image data URLs pass; script URLs fail", () => {
  for (const ok of ["", null, "https://x.test/a.png", "/uploads/a.png"]) {
    assert.doesNotThrow(() => update("User", { avatarUrl: ok }), String(ok));
  }
  for (const bad of [
    "javascript:alert(1)",
    "//evil.test/x",
    "data:image/svg+xml;base64,AAAA",
    "file:///etc/passwd",
  ]) {
    assert.throws(
      () => update("User", { avatarUrl: bad }),
      ValidationError,
      bad,
    );
  }
});

test("message bodies over 10000 characters are rejected", () => {
  const body = "x".repeat(10001);
  assert.throws(
    () => create("Message", { body, plainText: "ok" }),
    ValidationError,
  );
  assert.doesNotThrow(() =>
    create("Message", { body: "x".repeat(10000), plainText: "ok" }),
  );
});

test("opportunity links must be plain web URLs without credentials", () => {
  const base = {
    title: "T",
    link: "https://a.test/x",
    sourceUrl: "https://a.test",
  };
  assert.doesNotThrow(() => create("Opportunity", base));
  assert.throws(
    () => create("Opportunity", { ...base, link: "https://u:p@a.test/x" }),
    ValidationError,
  );
  assert.throws(
    () => create("Opportunity", { ...base, sourceUrl: "ftp://a.test" }),
    ValidationError,
  );
});

test("channel names are lowercased and must be kebab-case", () => {
  assert.equal(create("Channel", { name: " General " }).name, "general");
  assert.throws(
    () => create("Channel", { name: "has space" }),
    ValidationError,
  );
});

test("{ set } update wrappers are normalised too", () => {
  const out = update("User", { email: { set: " X@Y.Z " } });
  assert.equal(out.email.set, "x@y.z");
});

test("models without rules pass through untouched", () => {
  const data = { anything: 1 };
  assert.equal(create("Sprint2", data), data);
});
