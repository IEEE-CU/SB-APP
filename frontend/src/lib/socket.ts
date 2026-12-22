import { io, Socket } from "socket.io-client";

let socket: Socket | null = null;

// The socket authenticates with the httpOnly session cookie the browser sends on the
// handshake (withCredentials). No credential is held in script, so a reconnect after a
// password change uses the replacement cookie, and after logout there is none.
export function getSocket(): Socket {
  if (!socket) {
    socket = io(
      // Same origin by default (the Vite dev proxy and Caddy both forward /socket.io), so the
      // SameSite=Strict session cookie is sent.
      import.meta.env.VITE_API_BASE_URL?.replace("/api/v1", "") ||
        window.location.origin,
      {
        autoConnect: false,
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionAttempts: 10,
        withCredentials: true,
      },
    );
  }
  return socket;
}

export function connectSocket() {
  const s = getSocket();
  if (!s.connected) s.connect();
}

// After a password change the server closes this user's sockets and the old token no longer
// authenticates. Reconnect now (a socket the server closed does not reconnect by itself); the
// new connection reads the replacement token from storage. Mounted pages re-send their room
// joins on the resulting 'connect' (see socketRejoin.ts). Does nothing when no socket exists yet.
export function reconnectSocket() {
  if (!socket) return;
  socket.disconnect();
  socket.connect();
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
