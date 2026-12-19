"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { isSafeAssetUrl } = require("../../src/utils/urlSafety");

test("isSafeAssetUrl allows empty values, site paths, https URLs and raster data URLs", () => {
  for (const v of [
    "",
    null,
    undefined,
    "/uploads/logo.png",
    "https://example.org/logo.png",
    "data:image/png;base64,iVBORw0KGgo=",
    "data:image/jpeg;base64,/9j/4AAQ",
  ]) {
    assert.equal(isSafeAssetUrl(v), true, String(v));
  }
});

test("isSafeAssetUrl rejects script, file, svg, protocol-relative and oversized values", () => {
  for (const v of [
    "javascript:alert(1)",
    "file:///etc/passwd",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:text/html;base64,PGgxPg==",
    "//evil.example/x.png",
    "/\\evil.example",
    "https://example.org/" + "a".repeat(2100),
    "data:image/png;base64," + "A".repeat(2 * 1024 * 1024 + 10),
  ]) {
    assert.equal(isSafeAssetUrl(v), false, v.slice(0, 40));
  }
});
