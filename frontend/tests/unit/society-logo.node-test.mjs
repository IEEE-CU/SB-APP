// Unit tests for src/lib/societyLogo.ts.
//   node --test tests/unit/society-logo.node-test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { societyLogoSrc } from "../../src/lib/societyLogo.ts";

test("seeded short names map to a logo, case-insensitively", () => {
  assert.equal(societyLogoSrc("WIE"), "/logos/wie_logo.webp");
  assert.equal(societyLogoSrc("IEEE CS"), "/logos/cs_logo.png");
  assert.equal(societyLogoSrc("MTT-S"), "/logos/mtts_logo.webp");
});

test("unknown or non-string values give null", () => {
  assert.equal(societyLogoSrc("ComSoc"), null);
  assert.equal(societyLogoSrc(undefined), null);
  assert.equal(societyLogoSrc(42), null);
});

test("names that collide with Object.prototype members give null", () => {
  for (const name of ["constructor", "CONSTRUCTOR", "__proto__", "toString", "hasOwnProperty"]) {
    assert.equal(societyLogoSrc(name), null, name);
  }
});

test("every mapped logo file exists in public/logos", () => {
  for (const name of [
    "AESS",
    "APS",
    "CIS",
    "IEEE CS",
    "GRSS",
    "MTT-S",
    "PELS",
    "PES",
    "RAS",
    "SIGHT",
    "WIE",
  ]) {
    const src = societyLogoSrc(name);
    assert.ok(src, name);
    assert.ok(fs.existsSync(path.join("public", src)), src);
  }
});
