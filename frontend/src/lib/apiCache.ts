import axios, {
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";

// In-memory cache for GET requests, so returning to a page shows its data straight away.
// Live data (messages, presence, notifications, auth) is never cached.
//
// Freshness rules:
// - Each resource has a lifetime (TTL). Rarely changing lookups live longer than the 60 s default.
// - A write (POST/PUT/PATCH/DELETE) drops only the cached reads it can affect: the same
//   resource and the resources listed in RELATED. A write to any resource not listed in
//   RELATED is unknown territory, so it empties the whole cache (the safe default).
// - Changes made by other people show up when an entry expires or the page is reloaded.

const DEFAULT_TTL_MS = 60_000;
const LONG_TTL_MS = 5 * 60_000;

// First path segment -> lifetime. Only data that rarely changes gets the longer one.
const TTL_BY_RESOURCE: Record<string, number> = {
  me: LONG_TTL_MS,
  societies: LONG_TTL_MS,
  roles: LONG_TTL_MS,
  opportunities: LONG_TTL_MS,
};

// Resource written -> other resources whose cached reads that write can change.
const RELATED: Record<string, string[]> = {
  events: ["calendar"],
  projects: ["calendar", "reports"],
  tasks: ["calendar", "boards"],
  announcements: ["calendar"],
  reports: [],
  boards: ["calendar"],
  calendar: [],
};

export const resourceOf = (url: string) =>
  url.replace(/^\/+/, "").split(/[/?#]/)[0] ?? "";

const ttlFor = (url: string) =>
  TTL_BY_RESOURCE[resourceOf(url)] ?? DEFAULT_TTL_MS;
const SKIP =
  /\/(auth|user\/permissions|messages|notifications|presence|conversations|channels|community|ai|storage)(\/|\?|$)/;

interface Entry {
  at: number;
  response: AxiosResponse;
}

const cache = new Map<string, Entry>();
const inFlight = new Map<string, Promise<AxiosResponse>>();

const keyOf = (config: InternalAxiosRequestConfig) =>
  [
    String(config.headers?.Authorization ?? ""),
    String(config.headers?.["x-unit-id"] ?? ""),
    config.baseURL ?? "",
    config.url ?? "",
    JSON.stringify(config.params ?? {}),
  ].join("|");

export function clearApiCache() {
  cache.clear();
  inFlight.clear();
}

/** Drop cached reads affected by a write to `url`; unknown resources clear everything. */
export function invalidateForWrite(url: string) {
  const resource = resourceOf(url);
  const related = RELATED[resource];
  if (!related) {
    clearApiCache();
    return;
  }
  const affected = new Set([resource, ...related]);
  for (const map of [cache, inFlight] as Map<string, unknown>[]) {
    for (const key of [...map.keys()]) {
      const url = key.split("|")[3] ?? "";
      if (affected.has(resourceOf(url))) map.delete(key);
    }
  }
}

export function withCache(base: AxiosAdapter): AxiosAdapter {
  return async (config) => {
    const method = (config.method || "get").toLowerCase();
    if (method !== "get") {
      invalidateForWrite(config.url ?? "");
      // Drop again once the write has finished: a read that started during the write could
      // otherwise have cached the old data.
      return base(config).finally(() => invalidateForWrite(config.url ?? ""));
    }
    if (SKIP.test(config.url ?? "")) return base(config);

    const key = keyOf(config);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttlFor(config.url ?? "")) {
      return {
        ...hit.response,
        config,
        data: structuredClone(hit.response.data),
      };
    }

    const pending = inFlight.get(key);
    if (pending)
      return pending.then((r) => ({
        ...r,
        config,
        data: structuredClone(r.data),
      }));

    const request = base(config)
      .then((response) => {
        cache.set(key, { at: Date.now(), response });
        return response;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, request);
    return request;
  };
}

export const defaultAdapter = (config: InternalAxiosRequestConfig) =>
  axios.getAdapter(axios.defaults.adapter)(config);
