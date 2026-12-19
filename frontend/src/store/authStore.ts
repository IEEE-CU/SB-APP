import { create } from "zustand";
import type { User, Permission, AccessLevel } from "@/types/models";
import { authService } from "@/services/auth";
import api from "@/lib/api";
import { clearApiCache } from "@/lib/apiCache";
import { clearQueryCache } from "@/lib/queryClient";
import { disconnectSocket, reconnectSocket } from "@/lib/socket";
import { useSocietyStore } from "@/store/societyStore";

interface AuthState {
  token: string | null;
  user: User | null;
  permissions: Permission[];
  userRole: string;
  userScope: { type: string; societyId: string | null } | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  replaceToken: (token: string) => void;
  fetchPermissions: () => Promise<void>;
  /** Internal: the actual request. Call fetchPermissions instead. */
  _loadPermissions: () => Promise<void>;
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

// Keyed by session token and active society: neither a society switch nor a different login
// may reuse a request made for the old one.
let permissionsInFlight: {
  key: string;
  promise: Promise<void>;
} | null = null;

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
    clearApiCache();
    clearQueryCache();
    const res = await authService.login(email, password);
    const { token, user } = res.data.data;
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
    set({ token, user: user as User, isAuthenticated: true });
    await get().fetchPermissions();
  },

  register: async (name, email, password) => {
    useSocietyStore.getState().reset();
    clearApiCache();
    clearQueryCache();
    const res = await authService.register(name, email, password);
    const { token, user } = res.data.data;
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
    set({ token, user: user as User, isAuthenticated: true });
    await get().fetchPermissions();
  },

  logout: () => {
    // End the realtime session with the user: leaving the socket open would keep the previous
    // user's rooms and let it reconnect on its own.
    disconnectSocket();
    useSocietyStore.getState().reset();
    clearApiCache();
    clearQueryCache();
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

  // The token returned by a password change (the old one is no longer accepted).
  replaceToken: (token) => {
    localStorage.setItem("token", token);
    set({ token, isAuthenticated: true });
    reconnectSocket();
  },

  // The route guard, society switcher and StrictMode can all ask at once; share one request.
  fetchPermissions: () => {
    const key = `${get().token ?? ""}|${useSocietyStore.getState().activeSocietyId ?? ""}`;
    if (permissionsInFlight?.key === key) return permissionsInFlight.promise;
    const promise = get()
      ._loadPermissions()
      .finally(() => {
        if (permissionsInFlight?.promise === promise)
          permissionsInFlight = null;
      });
    permissionsInFlight = { key, promise };
    return promise;
  },

  _loadPermissions: async () => {
    const startedWith = get().token;
    try {
      const res = await api.get("/user/permissions");
      // A different user logged in (or the user logged out) while this was pending: drop it.
      if (get().token !== startedWith) return;
      const {
        permissions: perms = [],
        role = "",
        scope = null,
      } = res.data.data;
      localStorage.setItem("permissions", JSON.stringify(perms));
      localStorage.setItem("userRole", role);
      localStorage.setItem("userScope", JSON.stringify(scope));
      set({ permissions: perms, userRole: role, userScope: scope });
    } catch (error: any) {
      if (error?.response?.status === 401) {
        get().logout();
      }
      // Keep existing permissions if fetch fails (e.g. offline) unless unauthenticated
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
