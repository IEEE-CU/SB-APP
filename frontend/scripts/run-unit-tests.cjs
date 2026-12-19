#!/usr/bin/env node
"use strict";

// Runs tests/unit/*.node-test.mjs with explicit filenames, so it does not depend on shell
// wildcard expansion (cmd/PowerShell/sh differ) or on `node --test` glob support (Node 21+).
// The tests import .ts modules directly, which needs Node's built-in type stripping
// (on by default since Node 22.18; the repo pins Node 24); older Node fails with ERR_UNKNOWN_FILE_EXTENSION.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const [major, minor] = process.versions.node.split(".").map(Number);
const supported =
  (major === 22 && minor >= 18) || (major === 23 && minor >= 6) || major >= 24;
if (!supported) {
  console.error(
    `Frontend unit tests need Node 24 (see .nvmrc; built-in TypeScript type stripping); this is ${process.versions.node}.`,
  );
  process.exit(1);
}

const dir = path.join(__dirname, "..", "tests", "unit");
const files = fs
  .readdirSync(dir)
  .filter((name) => name.endsWith(".node-test.mjs"))
  .sort()
  .map((name) => path.join("tests", "unit", name));
if (files.length === 0) {
  console.error("No unit test files found in tests/unit.");
  process.exit(1);
}

const result = spawnSync(process.execPath, ["--test", ...files], {
  cwd: path.join(__dirname, ".."),
  stdio: "inherit",
});
process.exit(result.status === null ? 1 : result.status);
