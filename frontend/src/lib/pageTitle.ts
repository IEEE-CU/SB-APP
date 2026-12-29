export const APP_NAME = "IEEE Campus Community Hub";

/** The tab title for the deepest matched route that names itself. */
export function pageTitle(
  matches: readonly { route: { handle?: unknown } }[],
): string {
  for (let i = matches.length - 1; i >= 0; i--) {
    const handle = matches[i]?.route.handle as { title?: string } | undefined;
    if (handle?.title) return `${handle.title} · ${APP_NAME}`;
  }
  return APP_NAME;
}
