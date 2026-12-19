import axios from "axios";
import { applyRateLimitMessage } from "./rateLimit";
import { useSocietyStore } from "@/store/societyStore";
import { clearQueryCache } from "./queryClient";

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
    if (err.response?.status === 401) {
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
