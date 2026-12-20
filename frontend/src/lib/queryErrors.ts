// What to tell the user when a background refresh fails. Pure, so Node's test runner can run it.
//
// A failed first load already shows the page's own error state (with Retry). A failed refresh of
// data that is already on screen shows nothing at all: the old rows just sit there. These
// messages cover that case, one toast per kind (the id), so a burst of failing reads says it once.

export interface BackgroundFailure {
  /** Toast id: the same id replaces the toast instead of stacking another. */
  id: string;
  message: string;
}

interface ErrorLike {
  code?: string;
  name?: string;
  response?: { status?: number };
}

export function describeBackgroundFailure(
  error: unknown,
  online: boolean,
): BackgroundFailure | null {
  const e = (error ?? {}) as ErrorLike;
  // A read that was cancelled on purpose (page left, key changed) is not a failure.
  if (e.code === "ERR_CANCELED" || e.name === "CanceledError") return null;
  const status = e.response?.status;
  if (status === undefined) {
    return online
      ? {
          id: "refresh-failed",
          message: "Couldn't reach the server. Showing the last loaded data.",
        }
      : {
          id: "offline",
          message: "You're offline. Showing the last loaded data.",
        };
  }
  // 401 redirects to sign-in and 429 already carries its own readable message; 404 on a
  // refresh means the record is gone, which the detail page shows by itself.
  if (status === 401 || status === 404 || status === 429) return null;
  if (status === 403) {
    return {
      id: "forbidden",
      message: "You no longer have access to some of this data.",
    };
  }
  return {
    id: "refresh-failed",
    message: "Couldn't refresh. Showing the last loaded data.",
  };
}

/**
 * Should a page replace what it shows with the load error? No when a refresh failed for a
 * transient reason and a result (even an empty one) is already cached: the toast explains and
 * the last loaded data stays. Yes for a first load, and for failures that say the data is wrong
 * (403 access lost, 404 gone, 400). `data !== undefined` tells "never loaded" from "loaded, empty".
 */
export function showsLoadError(query: {
  isError: boolean;
  error: unknown;
  data?: unknown;
}): boolean {
  return (
    query.isError &&
    !(query.data !== undefined && isTransientFailure(query.error))
  );
}

/**
 * A failure that says nothing about the data itself: no response (offline, unreachable) or a
 * server error. When a refresh fails this way the rows or record already on screen stay, and the
 * toast explains. Any other failure (403 access lost, 404 gone, 400...) replaces them, because
 * the old copy may no longer be true.
 */
export function isTransientFailure(error: unknown): boolean {
  const status = (error as ErrorLike | null)?.response?.status;
  return status === undefined || status >= 500;
}
