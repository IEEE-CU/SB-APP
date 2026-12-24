import { test } from "node:test";
import assert from "node:assert/strict";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import {
  notificationPath,
  patchNotifications,
  withNotification,
  countUnsure,
  withRead,
} from "../../src/queries/notificationCache.ts";

const item = (id, isRead = false) => ({
  id,
  isRead,
  title: id,
  message: "m",
  type: "info",
  createdAt: "2026-01-01T00:00:00.000Z",
});
const body = (...data) => ({
  data,
  unreadCount: data.filter((n) => !n.isRead).length,
});

test("a new notification goes on top once, and the list stays at 50", () => {
  const one = withNotification(body(item("a")), item("b"));
  assert.deepEqual(
    one.data.map((n) => n.id),
    ["b", "a"],
  );
  assert.equal(one.unreadCount, 2);
  assert.equal(withNotification(one, item("b")), one);
  assert.equal(countUnsure(one, "a"), false);
  assert.equal(countUnsure(one, "older than the list"), true);
  // The next direct message updates the same unread notification.
  const newer = { ...item("a"), createdAt: "2026-01-02T00:00:00.000Z" };
  const bumped = withNotification(one, newer);
  assert.deepEqual(
    bumped.data.map((n) => n.id),
    ["a", "b"],
  );
  assert.equal(bumped.unreadCount, 2);
  assert.equal(withNotification(withRead(one, "a"), newer).unreadCount, 2);
  const full = body(...Array.from({ length: 50 }, (_, i) => item(`n${i}`)));
  const next = withNotification(full, item("new"));
  assert.equal(next.data.length, 50);
  assert.equal(next.unreadCount, 51, "unread ones beyond the list still count");
});

test("reading is counted once, for one or for all", () => {
  const start = body(item("a"), item("b"), item("c", true));
  const read = withRead(start, "a");
  assert.equal(read.unreadCount, 1);
  assert.equal(withRead(read, "a"), read);
  assert.equal(withRead(read, "unknown"), read);
  const all = withRead(read, null);
  assert.equal(all.unreadCount, 0);
  assert.ok(all.data.every((n) => n.isRead));
  assert.equal(withRead(all, null), all);
});

test("an event during a pending read restarts it, so an older answer cannot win", async () => {
  const client = new QueryClient();
  const key = ["notifications", "scope"];
  const answers = [];
  const observer = new QueryObserver(client, {
    queryKey: key,
    queryFn: () => new Promise((resolve) => answers.push(resolve)),
  });
  const stop = observer.subscribe(() => {});
  patchNotifications(client, key, (b) => withNotification(b, item("live")));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(answers.length, 2, "asked again");
  answers[0](body());
  answers[1](body(item("live")));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(client.getQueryData(key).unreadCount, 1);

  patchNotifications(client, key, (b) => withRead(b, "live"));
  assert.equal(client.getQueryData(key).unreadCount, 0);
  assert.equal(
    answers.length,
    2,
    "a settled list is patched without a request",
  );
  stop();
  client.clear();
});

test("only paths inside the app are followed", () => {
  assert.equal(notificationPath("/events/1"), "/events/1");
  for (const bad of [
    null,
    undefined,
    "",
    "events",
    "//evil.test",
    "/\\evil.test",
    "https://evil.test",
    "javascript:alert(1)",
  ])
    assert.equal(notificationPath(bad), null);
});
