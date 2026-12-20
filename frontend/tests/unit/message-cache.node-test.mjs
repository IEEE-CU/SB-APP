import { test, after } from "node:test";
import assert from "node:assert/strict";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import {
  channelMessagesKey,
  patchMessages,
  withMessage,
  withReplyCount,
} from "../../src/queries/messageCache.ts";

const clients = [];
const make = () => {
  const c = new QueryClient();
  clients.push(c);
  return c;
};
after(() => clients.forEach((c) => c.clear()));

const KEY = channelMessagesKey("tok|soc", "ch1");

test("withMessage appends a new message and ignores one already there", () => {
  const list = [{ id: "a" }];
  assert.deepEqual(withMessage(list, { id: "b" }), [{ id: "a" }, { id: "b" }]);
  assert.equal(withMessage(list, { id: "a" }), list);
});

test("withReplyCount changes only the parent", () => {
  const out = withReplyCount([{ id: "a" }, { id: "b" }], "b", 3);
  assert.deepEqual(out, [{ id: "a" }, { id: "b", replyCount: 3 }]);
});

test("the key has the shape [resource, scope, channel]", () => {
  assert.deepEqual(KEY, ["channel-messages", "tok|soc", "ch1"]);
});

test("patchMessages writes the change into the cached list", () => {
  const client = make();
  client.setQueryData(KEY, { data: [{ id: "a" }] });
  patchMessages(client, KEY, (l) => withMessage(l, { id: "b" }));
  assert.deepEqual(client.getQueryData(KEY).data, [{ id: "a" }, { id: "b" }]);
});

test("a duplicate event leaves the cached object untouched (no re-render)", () => {
  const client = make();
  client.setQueryData(KEY, { data: [{ id: "a" }] });
  const before = client.getQueryData(KEY);
  patchMessages(client, KEY, (l) => withMessage(l, { id: "a" }));
  assert.equal(client.getQueryData(KEY), before);
});

test("an event that arrives while the first load is in flight is not lost", async () => {
  const client = make();
  // the server's list; the first response is produced BEFORE the event and held back
  let server = [];
  let release;
  const gate = new Promise((r) => (release = r));
  let calls = 0;
  const observer = new QueryObserver(client, {
    queryKey: KEY,
    staleTime: 0,
    queryFn: async () => {
      calls += 1;
      const snapshot = { data: [...server] };
      if (calls === 1) await gate; // slow response that predates the event
      return snapshot;
    },
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await new Promise((r) => setTimeout(r, 10)); // first request is now pending
    assert.equal(calls, 1);
    // the event: the server now has the message, the first (stale) response does not
    server = [{ id: "x" }];
    patchMessages(client, KEY, (l) => withMessage(l, { id: "x" }));
    release();
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(client.getQueryData(KEY)?.data, [{ id: "x" }]);
  } finally {
    unsubscribe();
  }
});

test("an event during a refresh of cached messages is not overwritten by the older answer", async () => {
  const client = make();
  client.setQueryData(KEY, { data: [{ id: "a" }] });
  let server = [{ id: "a" }];
  let release;
  const gate = new Promise((r) => (release = r));
  let calls = 0;
  const observer = new QueryObserver(client, {
    queryKey: KEY,
    staleTime: 60_000,
    queryFn: async () => {
      calls += 1;
      const snapshot = { data: [...server] };
      if (calls === 1) await gate;
      return snapshot;
    },
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    void client.refetchQueries({ queryKey: KEY, exact: true });
    await new Promise((r) => setTimeout(r, 10));
    server = [{ id: "a" }, { id: "x" }];
    patchMessages(client, KEY, (l) => withMessage(l, { id: "x" }));
    release();
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(
      client.getQueryData(KEY)?.data.map((m) => m.id),
      ["a", "x"],
    );
  } finally {
    unsubscribe();
  }
});

test("another channel's cache is never touched", () => {
  const client = make();
  const other = channelMessagesKey("tok|soc", "ch2");
  client.setQueryData(other, { data: [{ id: "z" }] });
  client.setQueryData(KEY, { data: [] });
  patchMessages(client, KEY, (l) => withMessage(l, { id: "b" }));
  assert.deepEqual(client.getQueryData(other).data, [{ id: "z" }]);
});
