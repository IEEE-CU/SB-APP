import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

// The session cookie is SameSite=Strict, so the browser must reach the API on the page's own
// origin (this proxy), exactly as in production behind Caddy.
const proxyTarget = process.env.VITE_PROXY_TARGET || "http://localhost:5000";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: proxyTarget,
        changeOrigin: true,
      },
      "/socket.io": {
        target: proxyTarget,
        ws: true,
      },
    },
  },
});
