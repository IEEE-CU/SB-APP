import axios from "axios";
import { applyRateLimitMessage } from "./rateLimit";
import { useSocietyStore } from "@/store/societyStore";
import { clearQueryCache } from "./queryClient";
import { clearRecent } from "./recentSearch";

/** Set when a 401 ends a session; the sign-in page shows it once and clears it. */
export const SESSION_EXPIRED_KEY = "session-expired";

const PASSWORD_CHECKS = ["/auth/login", "/auth/change-password"];
const isPasswordCheck = (url?: string) =>
  PASSWORD_CHECKS.some((p) => (url ?? "").split("?")[0].endsWith(p));

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api/v1",
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  // The session cookie is attached by the browser. This header is what the server requires on
  // cookie-authenticated writes (CSRF defence): a cross-site form cannot add it.
  config.headers["x-requested-with"] = "sb-app";
  const unitId = useSocietyStore.getState().activeSocietyId;
  // a request that names its own unit keeps it
  if (unitId && !config.headers["x-unit-id"]) {
    config.headers["x-unit-id"] = unitId;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    // A 401 from a request that checks a password (sign-in, change-password) means "wrong
    // password": leave it to the form. Any other 401 means the session ended, whatever this tab
    // still holds in storage: reset and tell the sign-in page why.
    if (err.response?.status === 401 && !isPasswordCheck(err.config?.url)) {
      sessionStorage.setItem(SESSION_EXPIRED_KEY, "1");
      localStorage.removeItem("token");
      useSocietyStore.getState().reset();
      clearQueryCache();
      clearRecent();
      window.location.href = "/login";
    } else if (
      err.response?.status === 403 &&
      err.response?.data?.code === "PASSWORD_CHANGE_REQUIRED"
    ) {
      // An administrator reset this password: nothing works until the user chooses their own.
      if (window.location.pathname !== "/change-password") {
        window.location.href = "/change-password";
      }
    } else if (
      err.response?.status === 403 &&
      err.response?.data?.code === "UNIT_NOT_ALLOWED" &&
      err.config?.headers?.["x-unit-id"] &&
      useSocietyStore.getState().activeSocietyId
    ) {
      useSocietyStore.getState().clearActiveSociety();
      // No query cache clear: keys include the society, so the reset society reads fresh keys.
      window.dispatchEvent(new Event("unit-reset"));
    }
    // 429: readable message only, no automatic retry.
    applyRateLimitMessage(err);
    return Promise.reject(err);
  },
);

export default api;
