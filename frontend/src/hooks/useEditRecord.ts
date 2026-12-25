import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { classifyLoadError } from "@/components/layout/PageLayouts";
import { extractServerError } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import { currentScope } from "@/queries/useScope";
import { loadRecordForEdit } from "@/queries/editLoad";

type LoadStatus = "ready" | "not-found" | "forbidden" | "error";

interface Body<D> {
  data?: D;
}

interface EditRecordOptions<T> {
  // From the address; absent on a "new record" page.
  slug: string | undefined;
  canEdit: boolean;
  resource: string;
  failureMessage: string;
  // All of these but `fill` must be declared outside the component.
  listExtra?: unknown[];
  fetchList: (signal: AbortSignal) => Promise<Body<T[]>>;
  fetchDetail: (id: string, signal: AbortSignal) => Promise<Body<T | null>>;
  match: (row: T, slug: string) => boolean;
  titleOf: (record: T) => string;
  // Puts the record into the form. The record is read again when this changes,
  // so wrap it in useCallback.
  fill: (record: T) => void;
}

/** Loading the record an edit form starts from, and reporting a failed save. */
export function useEditRecord<T extends { id: string }>({
  slug,
  canEdit,
  resource,
  failureMessage,
  listExtra,
  fetchList,
  fetchDetail,
  match,
  titleOf,
  fill,
}: EditRecordOptions<T>) {
  const [loading, setLoading] = useState(!!slug);
  const [status, setStatus] = useState<LoadStatus>("ready");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [recordId, setRecordId] = useState<string | null>(null);
  const [recordTitle, setRecordTitle] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!slug || !canEdit) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    setStatus("ready");
    try {
      const { id, record } = await loadRecordForEdit<T>({
        client: queryClient,
        resource,
        scope: currentScope(),
        slug,
        listLimit: 100,
        listExtra,
        fetchList,
        fetchDetail,
        match,
      });
      setRecordId(id);
      if (!record) {
        setStatus("not-found");
        return;
      }
      setRecordTitle(titleOf(record));
      fill(record);
    } catch (err) {
      const classified = classifyLoadError(err, failureMessage);
      setStatus(classified.status);
      setLoadError(classified.message);
    } finally {
      setLoading(false);
    }
  }, [
    slug,
    canEdit,
    resource,
    failureMessage,
    listExtra,
    fetchList,
    fetchDetail,
    match,
    titleOf,
    fill,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveFailed = useCallback((err: unknown, fallback: string) => {
    const message = extractServerError(err, fallback);
    setServerError(message);
    toast.error(message);
  }, []);

  return {
    recordId,
    recordTitle,
    serverError,
    setServerError,
    saveFailed,
    /** The state props of the form layout. */
    gate: (isAuthorized: boolean) => ({
      loading,
      forbidden: !isAuthorized || status === "forbidden",
      notFound: status === "not-found",
      error: status === "error" ? loadError : null,
      onRetry: load,
    }),
  };
}
