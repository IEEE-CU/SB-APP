const jwt = require("jsonwebtoken");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { isTokenRevoked, JWT_ALGORITHM } = require("../utils/authTokens");
const { readCookie, COOKIE_NAME } = require("../utils/sessionCookie");

/**
 * Socket.IO handshake authentication.
 *
 * Mirrors the REST `authenticate` middleware: the JWT must verify and the
 * user it names must still exist. Failure messages are unchanged from the
 * previous inline middleware so clients see the same errors.
 *
 * @param {import("socket.io").Socket} socket
 * @param {(err?: Error) => void} next
 */
const authenticateSocket = async (socket, next) => {
  // Browsers authenticate with the httpOnly session cookie; scripts and tests may pass a token.
  const token =
    socket.handshake?.auth?.token ||
    readCookie(socket.handshake?.headers?.cookie, COOKIE_NAME);
  if (!token) {
    return next(new Error("Authentication error: Token required"));
  }

  let decoded;
  let pendingPasswordChange = false;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: [JWT_ALGORITHM],
    });
    if (!decoded || typeof decoded !== "object" || !decoded.id) {
      throw new Error("Token has no subject");
    }
    const user = isValidId(decoded.id)
      ? await prisma.user.findUnique({
          where: { id: decoded.id },
          select: {
            id: true,
            passwordChangedAt: true,
            passwordMustChange: true,
          },
        })
      : null;
    if (!user) {
      throw new Error("User not found");
    }
    if (isTokenRevoked(decoded, user)) {
      throw new Error("Session ended");
    }
    pendingPasswordChange = user.passwordMustChange === true;
  } catch {
    // Same message for a bad token and a missing user, and for lookup
    // failures (fail closed).
    return next(new Error("Authentication error: Invalid token"));
  }

  // Same rule as REST: after an administrator reset the account may do nothing in real time
  // until it has chosen its own password (the change replaces the session and reconnects).
  if (pendingPasswordChange) {
    return next(new Error("Authentication error: Password change required"));
  }

  socket.user = decoded;
  return next();
};

module.exports = { authenticateSocket };
