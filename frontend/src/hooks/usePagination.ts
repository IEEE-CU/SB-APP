import { useState, useCallback } from "react";

/** `resetOn`: what the list is narrowed by; a change of it starts again at the first page. */
export function usePagination(
  initialPage = 1,
  initialLimit = 20,
  resetOn = "",
) {
  const [page, setPage] = useState(initialPage);
  const [seen, setSeen] = useState(resetOn);
  if (seen !== resetOn) {
    setSeen(resetOn);
    setPage(initialPage);
  }
  const [limit] = useState(initialLimit);

  const goToPage = useCallback((newPage: number) => setPage(newPage), []);
  const nextPage = useCallback(() => setPage((p) => p + 1), []);
  const prevPage = useCallback(() => setPage((p) => Math.max(1, p - 1)), []);
  const reset = useCallback(() => setPage(1), []);

  return { page, limit, goToPage, nextPage, prevPage, reset };
}
