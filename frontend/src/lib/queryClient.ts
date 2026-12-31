import {
  CancelledError,
  QueryCache,
  QueryClient,
  type FetchQueryOptions,
} from "@tanstack/react-query";
import {
  describeBackgroundFailure,
  type BackgroundFailure,
} from "./queryErrors.ts";

// Server-state cache for REST reads (TanStack Query). Presence stays on sockets and is not
// cached here; chat messages and notifications are cached and patched by their socket events.
//
// Rules this module enforces:
// - Every query key is [resource, scope, ...rest]. The scope is the signed-in token plus the
//   active society, so another login or a society switch can never read the previous
//   account's cached data (it is a different key, and logout also empties the cache).
// - A write invalidates its own resource and the resources listed in RELATED. A write to a
//   resource that is not listed invalidates everything (the safe default, same as before).
// - Failed reads retry only when a retry can help (no response, or a 5xx). 4xx, including
//   401, 403, 404 and 429, never retry: retrying a 429 would spend more of the rate limit.

export const STALE_TIME_MS = 30_000;
export const LONG_STALE_TIME_MS = 5 * 60_000;
export const GC_TIME_MS = 5 * 60_000;
export const MAX_RETRIES = 2;

/** Resources whose data changes rarely get the longer stale time. */
export const LONG_STALE_RESOURCES = new Set([
  "me",
  "societies",
  "roles",
  "opportunities",
]);

export const staleTimeFor = (resource: string) =>
  LONG_STALE_RESOURCES.has(resource) ? LONG_STALE_TIME_MS : STALE_TIME_MS;

/** Resource written -> other resources whose cached reads that write can change. */
export const RELATED: Record<string, string[]> = {
  events: ["calendar", "tasks", "overview"],
  projects: ["calendar", "reports"],
  tasks: ["calendar", "overview"],
  announcements: ["calendar"],
  handover: ["societies", "appointments", "tasks", "calendar", "overview"],
  reports: ["overview"],
  calendar: [],
  channels: ["channel-messages"],
  "channel-messages": [],
  notifications: [],
  notes: [],
  permissions: [],
  audit: [],
  roadmap: [],
  finance: ["overview"],
  overview: [],
  search: [],
};

interface ErrorLike {
  response?: { status?: number };
}

/** Retry only when there was no response (network) or the server failed (5xx). */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_RETRIES) return false;
  const status = (error as ErrorLike | null)?.response?.status;
  if (status === undefined) return true;
  return status >= 500;
}

export const retryDelay = (attempt: number) =>
  Math.min(1000 * 2 ** attempt, 4000);

type FailureHandler = (failure: BackgroundFailure) => void;
let failureHandler: FailureHandler | null = null;

/** The app registers how failures are shown (a toast); tests leave it unset or set a spy. */
export function setBackgroundFailureHandler(handler: FailureHandler | null) {
  failureHandler = handler;
}

/**
 * Only a failed refresh of data already held is reported here. A query that has no data yet
 * shows its own error state on the page, so a toast on top would say the same thing twice.
 */
export function reportBackgroundFailure(
  error: unknown,
  hasData: boolean,
  online = typeof navigator === "undefined" ? true : navigator.onLine,
) {
  if (!hasData || !failureHandler) return;
  const failure = describeBackgroundFailure(error, online);
  if (failure) failureHandler(failure);
}

export function createQueryClient(
  overrides: { retryDelay?: (attempt: number) => number } = {},
) {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) =>
        reportBackgroundFailure(error, query.state.data !== undefined),
    }),
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        gcTime: GC_TIME_MS,
        retry: shouldRetry,
        retryDelay: overrides.retryDelay ?? retryDelay,
        // The old cache never refetched on focus; refetching would also spend rate limit.
        refetchOnWindowFocus: false,
        // Without this a query pauses forever while navigator.onLine is false, showing a
        // spinner instead of an error.
        networkMode: "always",
      },
      mutations: { networkMode: "always", retry: false },
    },
  });
}

export const queryClient = createQueryClient();

/** Identifies who is asking and for which society. Part of every query key. */
export const scopeOf = (
  token: string | null | undefined,
  societyId: string | null | undefined,
) => `${token ?? ""}|${societyId ?? ""}`;

export const queryKey = (
  resource: string,
  scope: string,
  ...rest: unknown[]
): unknown[] => [resource, scope, ...rest];

/**
 * Mark cached reads affected by a write to `resource` as stale and refetch the ones in use.
 *
 * Reads still loading for the first time are cancelled first: TanStack Query would otherwise
 * let them finish and keep their result, which the server may have produced before the write.
 * (Reads that already have data are cancelled and restarted by the invalidation itself.)
 * Read functions must pass the abort signal to the request for the cancel to take effect.
 *
 * `refetchActive: false` only marks reads stale. Use it when the page showing them is about to
 * go away (a delete from a detail page): refetching the deleted record would flash a 404.
 */
export async function invalidateAfterWrite(
  client: QueryClient,
  resource: string,
  { refetchActive = true }: { refetchActive?: boolean } = {},
): Promise<void> {
  const refetchType = refetchActive ? "active" : "none";
  const related = RELATED[resource];
  if (!related) {
    await client.cancelQueries();
    await client.invalidateQueries({ refetchType });
    return;
  }
  const filters = [resource, ...related].map((r) => ({ queryKey: [r] }));
  await Promise.all(filters.map((f) => client.cancelQueries(f)));
  await Promise.all(
    filters.map((f) => client.invalidateQueries({ ...f, refetchType })),
  );
}

/**
 * `fetchQuery` for a read that a write may cancel while it is running (invalidateAfterWrite
 * cancels related reads, and a read with no on-screen observer is not restarted by that).
 * A cancelled read is simply asked again, up to `attempts` times, but only while
 * `stillCurrent()` is true: logout and a login switch cancel everything on purpose, and asking
 * again would send an authenticated request for a session that no longer exists.
 */
export async function fetchQueryRetryingCancelled<T>(
  client: QueryClient,
  options: FetchQueryOptions<T, any, T, any>,
  stillCurrent: () => boolean = () => true,
  attempts = 3,
): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await client.fetchQuery(options);
    } catch (err) {
      if (!(err instanceof CancelledError) || i >= attempts || !stillCurrent())
        throw err;
    }
  }
}

/** Forget everything: logout, login, society switch, and the 401/403 reset paths. */
export function clearQueryCache(client: QueryClient = queryClient) {
  void client.cancelQueries();
  client.clear();
}

/**
 * Keep the previous page's rows on screen while the next page loads, but only inside one scope
 * (same login, same society). Across scopes the rows belong to someone else's view, so the
 * result is undefined and the page shows loading.
 */
export function keepWithinScope<T>(
  scope: string,
  previous: T | undefined,
  previousQuery: { queryKey: readonly unknown[] } | undefined,
): T | undefined {
  return previousQuery?.queryKey[1] === scope ? previous : undefined;
}
