const { Readable } = require("stream");

// Names are flat keys: no path separators, no traversal, no control chars.
function assertBlobName(blobName) {
  if (
    !blobName ||
    typeof blobName !== "string" ||
    blobName.length > 255 ||
    blobName === "." ||
    blobName === ".." ||
    // eslint-disable-next-line no-control-regex
    /[\\/\0-\x1f]/.test(blobName)
  ) {
    throw new Error(
      "Invalid blobName: a flat, non-empty name (no slashes or control characters) is required.",
    );
  }
}

function assertUploadBody({ buffer, stream }) {
  if (Buffer.isBuffer(buffer)) return buffer;
  if (stream instanceof Readable) return stream;
  throw new Error(
    "Invalid upload body: provide a Buffer (buffer) or a Readable (stream).",
  );
}

function notFound(blobName) {
  const err = new Error(`Blob "${blobName}" does not exist.`);
  err.code = "BLOB_NOT_FOUND";
  err.statusCode = 404;
  return err;
}

module.exports = { assertBlobName, assertUploadBody, notFound };
