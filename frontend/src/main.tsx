import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import toast, { Toaster } from "react-hot-toast";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient, setBackgroundFailureHandler } from "@/lib/queryClient";
import { ErrorBoundary } from "@/components/ui";
import { router } from "./routes";
import { useThemeStore } from "@/store/themeStore";
import "./index.css";

// A refresh that fails while old data is on screen would otherwise be silent.
setBackgroundFailureHandler(({ id, message }) => toast.error(message, { id }));

// After a new release the old page files are gone. Reload only if the server now serves a
// different build: a failure on the current one must not loop or throw away what was typed.
window.addEventListener("vite:preloadError", async () => {
  const html = await fetch("/index.html", { cache: "no-store" })
    .then((res) => (res.ok ? res.text() : null))
    .catch(() => null);
  if (html && !html.includes(new URL(import.meta.url).pathname)) {
    window.location.reload();
  }
});

// Initialize dark mode before mounting
useThemeStore.getState().initTheme();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ErrorBoundary>
    <Toaster
      position="top-right"
      // Toasts sit over the form's primary action; never let them intercept a click.
      toastOptions={{ duration: 3000, style: { pointerEvents: "none" } }}
    />
  </React.StrictMode>,
);
