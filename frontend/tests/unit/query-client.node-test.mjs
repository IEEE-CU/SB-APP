import test, { after } from "node:test";
import assert from "node:assert/strict";
import { QueryObserver } from "@tanstack/react-query";
import {
  createQueryClient,
  shouldRetry,
  scopeOf,
  queryKey,
  invalidateAfterWrite,
  clearQueryCache,
  staleTimeFor,
  RELATED,
  STALE_TIME_MS,
  LONG_STALE_TIME_MS,
} from "../../src/lib/queryClient.ts";

const err = (status) => ({
  response: status === undefined ? undefined : { status },
});
const made = [];
const fast = () => {
  const c = createQueryClient({ retryDelay: () => 1 });
  made.push(c);
  return c;
};
// Cache garbage-collection timers would keep the test process alive.
after(() => made.forEach((c) => c.clear()));

test("retry: network errors and 5xx retry, 4xx never does", () => {
  assert.equal(shouldRetry(0, err(undefined)), true);
  assert.equal(shouldRetry(0, err(500)), true);
  assert.equal(shouldRetry(0, err(503)), true);
  for (const s of [400, 401, 403, 404, 409, 422, 429])
    assert.equal(shouldRetry(0, err(s)), false, `status ${s}`);
  assert.equal(shouldRetry(0, null), true);
  assert.equal(shouldRetry(0, undefined), true);
});

test("retry: stops after two retries", () => {
  assert.equal(shouldRetry(1, err(500)), true);
  assert.equal(shouldRetry(2, err(500)), false);
  assert.equal(shouldRetry(3, err(undefined)), false);
});

test("a 429 is requested exactly once", async () => {
  const client = fast();
  let n = 0;
  await assert.rejects(
    client.fetchQuery({
      queryKey: ["events", "s"],
      queryFn: () => {
        n++;
        return Promise.reject(err(429));
      },
    }),
  );
  assert.equal(n, 1);
});

test("a 500 is tried three times in total, then fails", async () => {
  const client = fast();
  let n = 0;
  await assert.rejects(
    client.fetchQuery({
      queryKey: ["events", "s"],
      queryFn: () => {
        n++;
        return Promise.reject(err(500));
      },
    }),
  );
  assert.equal(n, 3);
});

test("a flaky read succeeds after a retry", async () => {
  const client = fast();
  let n = 0;
  const data = await client.fetchQuery({
    queryKey: ["events", "s"],
    queryFn: () =>
      ++n < 2 ? Promise.reject(err(undefined)) : Promise.resolve("ok"),
  });
  assert.equal(data, "ok");
  assert.equal(n, 2);
});

test("scope separates accounts and societies, and handles logged-out values", () => {
  assert.notEqual(scopeOf("a", "1"), scopeOf("b", "1"));
  assert.notEqual(scopeOf("a", "1"), scopeOf("a", "2"));
  assert.notEqual(scopeOf("a", null), scopeOf("a", "1"));
  assert.equal(scopeOf(null, null), "|");
  assert.equal(scopeOf(undefined, undefined), "|");
  // A token and society can't be confused by moving the separator.
  assert.notEqual(scopeOf("a|b", ""), scopeOf("a", "b"));
});

test("two accounts never share a cache entry for the same resource", async () => {
  const client = fast();
  let n = 0;
  const run = (scope) =>
    client.fetchQuery({
      queryKey: queryKey("tasks", scope),
      queryFn: async () => `${scope}:${++n}`,
    });
  assert.equal(await run(scopeOf("A", "1")), "A|1:1");
  assert.equal(await run(scopeOf("B", "1")), "B|1:2");
  assert.equal(await run(scopeOf("A", "1")), "A|1:1"); // A is still cached, unchanged
  assert.equal(n, 2);
});

test("a fresh read is served from the cache, concurrent reads share one request", async () => {
  const client = fast();
  let n = 0;
  const opts = {
    queryKey: queryKey("events", "s", 1),
    queryFn: async () => {
      await new Promise((r) => setTimeout(r, 10));
      return ++n;
    },
  };
  const [a, b] = await Promise.all([
    client.fetchQuery(opts),
    client.fetchQuery(opts),
  ]);
  assert.equal(a, 1);
  assert.equal(b, 1);
  assert.equal(await client.fetchQuery(opts), 1);
  assert.equal(n, 1);
});

test("stale times: long for lookups, default for everything else", () => {
  for (const r of ["me", "societies", "roles", "opportunities"])
    assert.equal(staleTimeFor(r), LONG_STALE_TIME_MS);
  for (const r of ["events", "tasks", "reports", "unknown"])
    assert.equal(staleTimeFor(r), STALE_TIME_MS);
});

async function seeded() {
  const client = fast();
  const counts = {};
  const read = (resource, scope = "s", ...rest) => {
    const opts = {
      queryKey: queryKey(resource, scope, ...rest),
      queryFn: async () => (counts[resource] = (counts[resource] ?? 0) + 1),
    };
    return client.fetchQuery(opts);
  };
  for (const r of [
    "events",
    "calendar",
    "projects",
    "reports",
    "tasks",
    "boards",
    "announcements",
    "societies",
  ])
    await read(r);
  return { client, counts, read };
}

const isStale = (client, resource, scope = "s") =>
  client.getQueryState(queryKey(resource, scope)).isInvalidated;

test("a write to events marks events, calendar and tasks stale, nothing else", async () => {
  const { client } = await seeded();
  await invalidateAfterWrite(client, "events");
  assert.equal(isStale(client, "events"), true);
  assert.equal(isStale(client, "calendar"), true);
  // completing an event creates a task
  assert.equal(isStale(client, "tasks"), true);
  for (const r of [
    "projects",
    "reports",
    "boards",
    "announcements",
    "societies",
  ])
    assert.equal(isStale(client, r), false, r);
});

test("every RELATED entry invalidates exactly itself plus its list", async () => {
  for (const [resource, related] of Object.entries(RELATED)) {
    const { client } = await seeded();
    await invalidateAfterWrite(client, resource);
    const expected = new Set([resource, ...related]);
    for (const r of [
      "events",
      "calendar",
      "projects",
      "reports",
      "tasks",
      "boards",
      "announcements",
      "societies",
    ])
      assert.equal(isStale(client, r), expected.has(r), `${resource} -> ${r}`);
  }
});

test("a write to an unknown resource invalidates everything", async () => {
  const { client } = await seeded();
  await invalidateAfterWrite(client, "somethingNew");
  for (const r of [
    "events",
    "calendar",
    "projects",
    "reports",
    "tasks",
    "boards",
    "announcements",
    "societies",
  ])
    assert.equal(isStale(client, r), true, r);
});

test("invalidation reaches every scope of the resource and refetches an active observer", async () => {
  const client = fast();
  let n = 0;
  const queryFn = async () => ++n;
  const observer = new QueryObserver(client, {
    queryKey: queryKey("events", "A|1"),
    queryFn,
  });
  const seen = [];
  const unsubscribe = observer.subscribe((r) => {
    if (r.data !== undefined) seen.push(r.data);
  });
  await new Promise((r) => setTimeout(r, 20));
  await client.fetchQuery({ queryKey: queryKey("events", "B|1"), queryFn });
  await invalidateAfterWrite(client, "events");
  await new Promise((r) => setTimeout(r, 20));
  unsubscribe();
  assert.equal(
    client.getQueryState(queryKey("events", "B|1")).isInvalidated,
    true,
  );
  assert.ok(seen.length >= 2, `active observer should refetch, saw ${seen}`);
});

test("a write during an in-flight read: the read result is replaced by a refetch", async () => {
  const client = fast();
  let version = 0;
  let release;
  const gate = new Promise((r) => (release = r));
  const key = queryKey("events", "s");
  // Like axios given { signal }: an aborted read rejects instead of resolving late with old data.
  const queryFn = async ({ signal }) => {
    const v = version;
    if (v === 0) {
      await Promise.race([
        gate,
        new Promise((_, rej) =>
          signal.addEventListener("abort", () => rej(new Error("aborted"))),
        ),
      ]);
    }
    return v;
  };
  const observer = new QueryObserver(client, { queryKey: key, queryFn });
  const seen = [];
  const unsubscribe = observer.subscribe((r) => {
    if (r.data !== undefined) seen.push(r.data);
  });
  await new Promise((r) => setTimeout(r, 5));
  version = 1; // the write lands while the old read is still in flight
  const done = invalidateAfterWrite(client, "events");
  release();
  await done;
  await new Promise((r) => setTimeout(r, 20));
  unsubscribe();
  assert.equal(
    seen.at(-1),
    1,
    `last value should be the post-write read, saw ${seen}`,
  );
});

test("clearQueryCache empties the cache and drops in-flight reads", async () => {
  const { client } = await seeded();
  assert.ok(client.getQueryCache().getAll().length > 0);
  clearQueryCache(client);
  assert.equal(client.getQueryCache().getAll().length, 0);
});

test("clearing the cache while a read is in flight does not resurrect old data", async () => {
  const client = fast();
  let release;
  const gate = new Promise((r) => (release = r));
  const key = queryKey("tasks", "A|1");
  const pending = client
    .fetchQuery({
      queryKey: key,
      queryFn: async () => {
        await gate;
        return "A-data";
      },
    })
    .catch(() => "cancelled");
  await new Promise((r) => setTimeout(r, 5));
  clearQueryCache(client); // logout
  release();
  await pending;
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(client.getQueryData(key), undefined);
});

test("mutations never retry", async () => {
  const client = fast();
  let n = 0;
  const m = client.getMutationCache().build(client, {
    mutationFn: () => {
      n++;
      return Promise.reject(err(500));
    },
  });
  await assert.rejects(m.execute());
  assert.equal(n, 1);
});

test("defaults: no refetch on focus, queries do not pause offline", () => {
  const d = fast().getDefaultOptions().queries;
  assert.equal(d.refetchOnWindowFocus, false);
  assert.equal(d.networkMode, "always");
  assert.equal(d.staleTime, STALE_TIME_MS);
});

test("refetchActive:false marks an observed read stale without refetching it; default refetches", async () => {
  const client = fast();
  let n = 0;
  const observer = new QueryObserver(client, {
    queryKey: queryKey("events", "s", "detail", "1"),
    queryFn: async () => ++n,
  });
  const unsubscribe = observer.subscribe(() => {});
  await observer.refetch();
  assert.equal(n, 1);
  await invalidateAfterWrite(client, "events", { refetchActive: false });
  assert.equal(n, 1);
  assert.equal(
    client.getQueryState(queryKey("events", "s", "detail", "1")).isInvalidated,
    true,
  );
  await invalidateAfterWrite(client, "events");
  assert.equal(n, 2);
  unsubscribe();
});

test("keepWithinScope keeps the previous rows inside one scope and drops them across scopes", async () => {
  const { keepWithinScope } = await import("../../src/lib/queryClient.ts");
  const rows = { data: [1] };
  assert.equal(
    keepWithinScope("t|s", rows, { queryKey: ["events", "t|s", "list", 1] }),
    rows,
  );
  // another society or another login: never show the old view while loading
  assert.equal(
    keepWithinScope("t|other", rows, {
      queryKey: ["events", "t|s", "list", 1],
    }),
    undefined,
  );
  assert.equal(
    keepWithinScope("u|s", rows, { queryKey: ["events", "t|s", "list", 1] }),
    undefined,
  );
  // nothing before it
  assert.equal(keepWithinScope("t|s", undefined, undefined), undefined);
});
