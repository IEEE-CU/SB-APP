/*
 * What was last opened from the search, kept in this browser. Titles can be
 * sensitive: it is kept per account and removed when the session ends, and at the next sign-in.
 */
const PREFIX = "recent-search:";
const KEEP = 5;

/** Where a result leads. */
export interface Target {
  path?: string;
  /** The unit to show first, for pages that show one at a time. */
  unit?: string;
  /** Open (or start) the conversation with this person. */
  person?: string;
}

export interface Recent {
  key: string;
  title: string;
  detail: string;
  target: Target;
}

export function readRecent(userId: string | undefined): Recent[] {
  if (!userId) return [];
  try {
    const list = JSON.parse(localStorage.getItem(PREFIX + userId) ?? "[]");
    return Array.isArray(list)
      ? list.filter((r) => r?.key && r.title && r.target).slice(0, KEEP)
      : [];
  } catch {
    return [];
  }
}

export function addRecent(userId: string | undefined, item: Recent) {
  if (!userId) return;
  const list = [item, ...readRecent(userId).filter((r) => r.key !== item.key)];
  try {
    localStorage.setItem(PREFIX + userId, JSON.stringify(list.slice(0, KEEP)));
  } catch {
    // storage full or blocked: the search works without it
  }
}

export function clearRecent() {
  for (const key of Object.keys(localStorage))
    if (key.startsWith(PREFIX)) localStorage.removeItem(key);
}
