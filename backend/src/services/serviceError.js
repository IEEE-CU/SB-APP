"use strict";

/**
 * A rule a service enforces, with the HTTP answer it maps to. Routes turn it
 * into { success: false, message } with `statusCode`; anything else is an
 * unexpected error and goes to the global error handler.
 */
class ServiceError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = "ServiceError";
    this.statusCode = statusCode;
  }
}

/** Express catch helper: answer a ServiceError, pass everything else on. */
function respondOrNext(res, next, error) {
  if (error instanceof ServiceError) {
    return res
      .status(error.statusCode)
      .json({ success: false, message: error.message });
  }
  return next(error);
}

module.exports = { ServiceError, respondOrNext };
