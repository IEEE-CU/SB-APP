import api from "@/lib/api";
import {
  fetchQueryRetryingCancelled,
  queryClient,
  queryKey,
  scopeOf,
  staleTimeFor,
} from "@/lib/queryClient";
import { useAuthStore } from "@/store/authStore";
import { currentScope } from "./useScope";
import { societyService } from "@/services/societies";

/**
 * The signed-in user's units (and, for people who see everything, the society list), read
 * through the query cache: several components and StrictMode ask at mount, and they now share
 * one request. `fresh` skips the cached copy for the "societies changed" and "unit reset"
 * events, where the old answer is known to be wrong.
 *
 * Units do not depend on the active society, so the key leaves it out; otherwise picking a
 * society would look like a new read.
 */
export async function loadUnits({ fresh = false }: { fresh?: boolean } = {}) {
  const token = useAuthStore.getState().token;
  const staleTime = fresh ? 0 : staleTimeFor("me");
  const unitsKey = queryKey("me", scopeOf(token, null), "units");
  // A fresh read after a reset must not join a request still pending for the society that was
  // just rejected: drop it so the new read is made without that society.
  if (fresh) queryClient.removeQueries({ queryKey: unitsKey, exact: true });
  const sameSession = () => useAuthStore.getState().token === token;
  const body = await fetchQueryRetryingCancelled(
    queryClient,
    {
      queryKey: unitsKey,
      queryFn: ({ signal }) =>
        api.get("/me/units", { signal }).then((r) => r.data),
      staleTime,
    },
    sameSession,
  );
  const data = body?.data || body || {};
  const seesAll = Boolean(data.seesAll);
  let societies: unknown[] | undefined;
  if (seesAll) {
    // Same key as the societies list hook, so the Societies page gets this for free.
    const res = await fetchQueryRetryingCancelled(
      queryClient,
      {
        queryKey: queryKey("societies", currentScope(), "list", 1, 100, false),
        queryFn: ({ signal }) =>
          societyService
            .getSocieties(1, 100, false, signal)
            .then((r) => r.data),
        staleTime,
      },
      sameSession,
    );
    societies = res.data || [];
  }
  return { data, seesAll, societies };
}
