export function PageLoading() {
  return (
    <div
      role="status"
      className="min-h-screen flex items-center justify-center bg-canvas text-body-sm text-ink-muted"
    >
      Loading…
    </div>
  );
}

/** A page that could not be downloaded or crashed while showing. */
export function PageLoadError() {
  return (
    <div
      role="alert"
      className="min-h-screen flex flex-col items-center justify-center gap-4 bg-canvas p-4 text-center"
    >
      <p className="text-title text-ink">This page did not load</p>
      <p className="text-body-sm text-ink-muted">
        Check your connection, then reload.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="px-4 py-2 rounded-md bg-primary text-on-primary text-caption font-medium hover:bg-primary-active"
      >
        Reload
      </button>
    </div>
  );
}
