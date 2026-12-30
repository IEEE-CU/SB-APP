import { create } from "zustand";
import { clearRecent } from "@/lib/recentSearch";
import type { User, Permission, AccessLevel } from "@/types/models";
import { authService } from "@/services/auth";
import api from "@/lib/api";
import {
  clearQueryCache,
  fetchQueryRetryingCancelled,
  queryClient,
  queryKey,
  scopeOf,
} from "@/lib/queryClient";
import { disconnectSocket, reconnectSocket } from "@/lib/socket";
import { newSessionMarker } from "@/lib/sessionMarker";
import { useSocietyStore } from "@/store/societyStore";

interface AuthState {
  token: string | null;
  user: User | null;
  permissions: Permission[];
  userRole: string;
  userScope: { type: string; societyId: string | null } | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Ends the session on the server first (cookie), then locally. Rejects if the server call fails. */
  logout: () => Promise<void>;
  /** Local cleanup only (no network): for a session the server already rejected. */
  clearLocalSession: () => void;
  /** After a password change the server issued a new session cookie: renew the marker. */
  renewSession: () => void;
  /** False when they could not be read and the earlier ones are still in place. */
  fetchPermissions: () => Promise<boolean>;
  /** Internal: the actual request. Call fetchPermissions instead. */
  _loadPermissions: () => Promise<boolean>;
  getAccessLevel: (module: string) => AccessLevel;
  updateUserProfile: (data: Partial<User>) => void;
}

const safeParseJSON = <T>(key: string, fallback: T): T => {
  try {
    const val = localStorage.getItem(key);
    return val ? JSON.parse(val) : fallback;
  } catch {
    return fallback;
  }
};

export const useAuthStore = create<AuthState>((set, get) => ({
  token: localStorage.getItem("token"),
  user: safeParseJSON<User | null>("user", null),
  permissions: safeParseJSON<Permission[]>("permissions", []),
  userRole: localStorage.getItem("userRole") || "",
  userScope: safeParseJSON<{ type: string; societyId: string | null } | null>(
    "userScope",
    null,
  ),
  isAuthenticated: !!localStorage.getItem("token"),

  login: async (email, password) => {
    useSocietyStore.getState().reset();
    clearQueryCache();
    // whatever an earlier session left in this browser
    clearRecent();
    const res = await authService.login(email, password);
    // The server has set the httpOnly session cookie; the JWT in the body is not kept.
    const { user } = res.data.data;
    const token = newSessionMarker();
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
    set({ token, user: user as User, isAuthenticated: true });
    await get().fetchPermissions();
  },

  logout: async () => {
    // Only the server can clear the httpOnly cookie. If that fails, keep the session so the user can retry.
    await api.post("/auth/logout", undefined, { timeout: 8000 });
    get().clearLocalSession();
  },

  clearLocalSession: () => {
    // End the realtime session with the user: leaving the socket open would keep the previous
    // user's rooms and let it reconnect on its own.
    disconnectSocket();
    useSocietyStore.getState().reset();
    clearQueryCache();
    clearRecent();
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    localStorage.removeItem("permissions");
    localStorage.removeItem("userRole");
    localStorage.removeItem("userScope");
    set({
      token: null,
      user: null,
      permissions: [],
      userRole: "",
      userScope: null,
      isAuthenticated: false,
    });
  },

  // A password change replaces the session cookie (the old one is no longer accepted).
  renewSession: () => {
    const token = newSessionMarker();
    localStorage.setItem("token", token);
    set({ token, isAuthenticated: true });
    reconnectSocket();
  },

  // The route guard, society switcher and StrictMode can all ask at once. The request goes
  // through the query cache, which shares one in-flight read per session token and active
  // society (so neither a society switch nor a different login reuses the old one). Permissions
  // are never served from the cache: staleTime 0 only dedupes concurrent reads.
  fetchPermissions: () => get()._loadPermissions(),

  _loadPermissions: async () => {
    const startedWith = get().token;
    try {
      const cacheScope = scopeOf(
        startedWith,
        useSocietyStore.getState().activeSocietyId,
      );
      const body = await fetchQueryRetryingCancelled(
        queryClient,
        {
          queryKey: queryKey("me", cacheScope, "permissions"),
          queryFn: ({ signal }) =>
            api.get("/user/permissions", { signal }).then((r) => r.data),
          staleTime: 0,
          retry: false,
        },
        () => get().token === startedWith,
      );
      const res = { data: body };
      // A different user logged in (or the user logged out) while this was pending: drop it.
      if (get().token !== startedWith) return false;
      const {
        permissions: perms = [],
        role = "",
        scope = null,
      } = res.data.data;
      localStorage.setItem("permissions", JSON.stringify(perms));
      localStorage.setItem("userRole", role);
      localStorage.setItem("userScope", JSON.stringify(scope));
      set({ permissions: perms, userRole: role, userScope: scope });
      return true;
    } catch (error: any) {
      if (error?.response?.status === 401) {
        get().clearLocalSession();
      }
      // Keep existing permissions if fetch fails (e.g. offline) unless unauthenticated
      return false;
    }
  },

  getAccessLevel: (module) => {
    const perm = get().permissions.find((p) => p.module === module);
    return perm?.accessLevel || "none";
  },

  updateUserProfile: (data) => {
    const currentUser = get().user;
    if (currentUser) {
      const updatedUser = { ...currentUser, ...data };
      localStorage.setItem("user", JSON.stringify(updatedUser));
      set({ user: updatedUser });
    }
  },
}));
