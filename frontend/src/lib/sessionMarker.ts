// The login session itself is an httpOnly cookie the browser keeps and scripts cannot read.
// This marker is NOT a credential: it is a random value kept in localStorage only so the app
// knows a session exists (route guard) and can scope its query cache per login. It is replaced
// on every login and password change, and removed on logout or when the server says 401.
export const SESSION_MARKER_KEY = "token";

// getRandomValues works on plain-HTTP deployments too; randomUUID needs a secure context.
export const newSessionMarker = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};
