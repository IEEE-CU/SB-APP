// Storage error mapping: an oversized upload is 413 and a missing blob is 404,
// through the real errorHandler (not a 500).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const multer = require("multer");

const { errorHandler } = require("../../src/middleware/errorHandler");
const {
  notFound,
} = require("../../src/services/storage/storage-provider/common");

function run(err) {
  const res = {
    code: null,
    body: null,
    status(c) {
      this.code = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  };
  const orig = console.error;
  console.error = () => {};
  try {
    errorHandler(err, {}, res, () => {});
  } finally {
    console.error = orig;
  }
  return res;
}

test("multer LIMIT_FILE_SIZE maps to 413", () => {
  const res = run(new multer.MulterError("LIMIT_FILE_SIZE", "file"));
  assert.equal(res.code, 413);
  assert.equal(res.body.success, false);
});

test("other multer errors map to 400", () => {
  const res = run(new multer.MulterError("LIMIT_UNEXPECTED_FILE", "x"));
  assert.equal(res.code, 400);
});

test("a missing blob maps to 404", () => {
  const res = run(notFound("gone.bin"));
  assert.equal(res.code, 404);
  assert.match(res.body.message, /does not exist/i);
});
