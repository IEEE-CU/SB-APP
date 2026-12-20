import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Optimistic edits to a cached list.
 *
 * In-flight reads of the list are cancelled first, so a response that was produced before the edit
 * cannot land afterwards and undo it. A missing cache entry is left alone (nothing to patch).
 * Every write settles through useWrite, which refetches, so a wrong guess here is corrected by the
 * server's answer. Reverts are per row (not a whole-list snapshot) so two edits in flight do not
 * undo each other when one fails.
 */
export async function patchRows<T>(
  client: QueryClient,
  key: QueryKey,
  fn: (rows: T[]) => T[],
  opts: { revert?: boolean } = {},
): Promise<void> {
  await client.cancelQueries({ queryKey: key, exact: true });
  client.setQueryData<T[]>(key, (old) => (old ? fn(old) : old));
  // A rollback runs after the write's own refetch may have been cancelled above, so ask the
  // server again: the rolled-back guess must not be the last word.
  if (opts.revert) {
    await client.invalidateQueries({ queryKey: key, exact: true });
  }
}

export const patchById =
  <T extends { id: string }>(id: string, patch: Partial<T>) =>
  (rows: T[]): T[] =>
    rows.map((r) => (r.id === id ? { ...r, ...patch } : r));

export const removeById =
  <T extends { id: string }>(id: string) =>
  (rows: T[]): T[] =>
    rows.filter((r) => r.id !== id);

/** Put a removed row back where it was (end of list if the list shrank), once. */
export const reinsert =
  <T extends { id: string }>(row: T, index: number) =>
  (rows: T[]): T[] =>
    rows.some((r) => r.id === row.id)
      ? rows
      : [
          ...rows.slice(0, Math.min(index, rows.length)),
          row,
          ...rows.slice(Math.min(index, rows.length)),
        ];
