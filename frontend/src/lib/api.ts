import axios from "axios";
import { applyRateLimitMessage } from "./rateLimit";
import { useSocietyStore } from "@/store/societyStore";
import { clearQueryCache } from "./queryClient";

/** Set when a 401 ends a session; the sign-in page shows it once and clears it. */
export const SESSION_EXPIRED_KEY = "session-expired";

const PASSWORD_CHECKS = ["/auth/login", "/auth/change-password"];
const isPasswordCheck = (url?: string) =>
  PASSWORD_CHECKS.some((p) => (url ?? "").split("?")[0].endsWith(p));

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api/v1",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const unitId = useSocietyStore.getState().activeSocietyId;
  if (unitId) {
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
      window.location.href = "/login";
    } else if (
      err.response?.status === 403 &&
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
