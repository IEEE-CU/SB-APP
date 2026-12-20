// Columns that name a unique constraint in a message the API has always used.
const uniqueField = (err) => {
  const target = err.meta && err.meta.target;
  const fields = Array.isArray(target) ? target : target ? [target] : [];
  return fields.length ? fields[0] : "value";
};

/**
 * Field-level messages for a value Prisma refused, without echoing its internals: only
 * the names of the offending arguments are taken from the error text.
 */
function prismaValidationMessages(err) {
  const text = String(err && err.message);
  const fields = new Set();
  for (const re of [
    /Invalid value for argument `(\w+)`/g,
    /Argument `(\w+)`: Invalid value/g,
    /Argument `(\w+)` is missing/g,
    /Unknown argument `(\w+)`/g,
  ]) {
    for (const match of text.matchAll(re)) fields.add(match[1]);
  }
  return fields.size
    ? [...fields].map((f) => `Path \`${f}\` has an invalid value.`)
    : ["A value is invalid."];
}

/**
 * Maps a Prisma/PostgreSQL error to an HTTP answer, or returns null when it is
 * not one we recognise (the caller then treats it as an unexpected 500).
 * Messages never include SQL, table names beyond the field, or connection detail.
 */
function mapPrismaError(err) {
  switch (err.code) {
    case "P2002": // unique constraint
      return { status: 400, message: `${uniqueField(err)} already exists.` };
    case "P2003": // foreign key
      return { status: 400, message: "A referenced record does not exist." };
    case "P2025": // record to update/delete not found
      return { status: 404, message: "Record not found." };
    case "P2023": // malformed id and similar inconsistent column data
    case "P2007":
      return { status: 400, message: "Invalid ID format." };
    case "P2004": // a CHECK constraint refused the row
      return { status: 400, message: "Validation Error" };
    default:
      return null;
  }
}

/**
 * Global error handling middleware
 */
const errorHandler = (err, req, res, _next) => {
  console.error("Error:", err);

  // Write-rule violation (db/validation.js)
  if (err.name === "ValidationError") {
    const messages = Array.isArray(err.errors)
      ? err.errors
      : Object.values(err.errors || {}).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: "Validation Error",
      errors: messages,
    });
  }

  // A value Prisma refused before it reached the database (unknown enum value, wrong
  // type, missing required field). The message names internals, so it is not echoed.
  if (err.name === "PrismaClientValidationError") {
    return res.status(400).json({
      success: false,
      message: "Validation Error",
      errors: prismaValidationMessages(err),
    });
  }

  // Prisma known request errors (PostgreSQL constraint violations)
  if (
    err.name === "PrismaClientKnownRequestError" ||
    typeof err.code === "string"
  ) {
    const prismaResponse = mapPrismaError(err);
    if (prismaResponse) {
      return res.status(prismaResponse.status).json({
        success: false,
        message: prismaResponse.message,
      });
    }
  }

  // Multer upload errors are client errors: an oversized file is 413, anything
  // else (unexpected field, too many parts, ...) is 400.
  if (err.name === "MulterError") {
    const tooLarge = err.code === "LIMIT_FILE_SIZE";
    return res.status(tooLarge ? 413 : 400).json({
      success: false,
      message: tooLarge ? "File too large" : err.message,
    });
  }

  // Default server error. Unexpected (5xx) errors can carry internal detail
  // (DB connection strings, stack fragments, etc.) that shouldn't reach the
  // client in production - the full error is already logged above.
  const statusCode = err.statusCode || 500;
  const message =
    statusCode >= 500 && process.env.NODE_ENV === "production"
      ? "Internal Server Error"
      : err.message || "Internal Server Error";

  res.status(statusCode).json({
    success: false,
    message,
  });
};

/**
 * 404 handler
 */
const notFound = (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`,
  });
};

module.exports = { errorHandler, notFound, mapPrismaError };
