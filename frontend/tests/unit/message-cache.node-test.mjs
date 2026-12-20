import { test, after } from "node:test";
import assert from "node:assert/strict";
import { QueryClient } from "@tanstack/react-query";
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

test("an event before anything is cached restarts the read instead of being lost", () => {
  const client = make();
  let invalidated = 0;
  client.invalidateQueries = (filters) => {
    invalidated += 1;
    assert.deepEqual(filters.queryKey, KEY);
    return Promise.resolve();
  };
  patchMessages(client, KEY, (l) => withMessage(l, { id: "x" }));
  assert.equal(invalidated, 1);
  assert.equal(client.getQueryData(KEY), undefined);
});

test("another channel's cache is never touched", () => {
  const client = make();
  const other = channelMessagesKey("tok|soc", "ch2");
  client.setQueryData(other, { data: [{ id: "z" }] });
  client.setQueryData(KEY, { data: [] });
  patchMessages(client, KEY, (l) => withMessage(l, { id: "b" }));
  assert.deepEqual(client.getQueryData(other).data, [{ id: "z" }]);
});
