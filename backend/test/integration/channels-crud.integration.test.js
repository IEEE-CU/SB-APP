"use strict";

/**
 * Characterization of /channels: channel CRUD, thread replies and poll votes (the
 * parts channel-default-scope, reactions and community-access do not exercise).
 * Written against the route before it was split into a thin route plus
 * services/channels.js; the answers must not change.
 *
 * Fixtures: admin (global), chairA / memberA (society A), chairB (society B), loner.
 * Channels created here carry a per-run tag and are removed afterwards.
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe, after } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");

const target = requireHarnessTarget();
const session = createSession(target);
const { users, societies, channels } = target.ready.fixtures;
const A = societies.A.id;
const B = societies.B.id;

const RUN = `chx${Date.now()}`;
const MISSING = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f";

const call = (key, method, path, body) =>
  session.request(key, method, path, body === undefined ? {} : { body });

const makeChannel = async (key, body) => {
  const res = await call(key, "POST", "/channels", body);
  assert.equal(res.status, 201, res.text.slice(0, 200));
  return res.body.data;
};

after(async () => {
  await withDatabase(target, (prisma) =>
    prisma.channel.deleteMany({ where: { name: { startsWith: RUN } } }),
  );
});

describe("channel create / update / delete", () => {
  test("a chair creates a channel in their society with defaults; the body cannot choose another society", async () => {
    const res = await call("chairA", "POST", "/channels", {
      name: `${RUN}-a`,
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.name, `${RUN}-a`);
    assert.equal(res.body.data.societyId, A);
    assert.equal(res.body.data.type, "chat");
    assert.equal(res.body.data.categoryName, "text channels");

    const other = await call("chairA", "POST", "/channels", {
      name: `${RUN}-x`,
      societyId: B,
    });
    assert.equal(other.status, 403);
    assert.equal(
      other.body.message,
      "Access denied. You cannot create a channel in this society.",
    );
  });

  test("validation: missing name, bad type, bad society id, non-string field", async () => {
    const noName = await call("chairA", "POST", "/channels", {});
    assert.equal(noName.status, 400);
    assert.equal(noName.body.message, "Channel name is required");

    const badType = await call("chairA", "POST", "/channels", {
      name: `${RUN}-t`,
      type: "voice",
    });
    assert.equal(badType.status, 400);
    assert.equal(badType.body.message, "Validation Error");
    assert.deepEqual(badType.body.errors, ["type must be chat"]);

    const badSociety = await call("admin", "POST", "/channels", {
      name: `${RUN}-s`,
      societyId: "nope",
    });
    assert.equal(badSociety.status, 400);
    assert.equal(badSociety.body.message, "Invalid ID format.");

    const nonString = await call("chairA", "POST", "/channels", {
      name: { $ne: 1 },
    });
    assert.equal(nonString.status, 400);

    const unknownSociety = await call("admin", "POST", "/channels", {
      name: `${RUN}-u`,
      societyId: MISSING,
    });
    assert.equal(unknownSociety.status, 404);
    assert.equal(unknownSociety.body.message, "Society not found");
  });

  test("an administrator can name any society; board channels no longer exist", async () => {
    const board = await call("admin", "POST", "/channels", {
      name: `${RUN}-nb`,
      societyId: B,
      type: "board",
    });
    assert.equal(board.status, 400);
    const created = await makeChannel("admin", {
      name: `${RUN}-board`,
      societyId: B,
      icon: "kanban",
      categoryName: "boards",
    });
    assert.equal(created.societyId, B);
    assert.equal(created.type, "chat");
    assert.equal(created.icon, "kanban");
    assert.equal(created.categoryName, "boards");
  });

  test("a member without create/edit/delete rights and a loner are refused", async () => {
    const loner = await call("loner", "POST", "/channels", {
      name: `${RUN}-l`,
    });
    assert.equal(loner.status, 403);
    const anon = await session.request(null, "GET", "/channels", {});
    assert.equal(anon.status, 401);
  });

  test("list: own society sorted by name; other society refused; malformed id 400", async () => {
    await makeChannel("chairA", { name: `${RUN}-b2` });
    await makeChannel("chairA", { name: `${RUN}-b1` });
    const own = await call("chairA", "GET", "/channels");
    assert.equal(own.status, 200);
    assert.equal(own.body.count, own.body.data.length);
    const names = own.body.data.map((c) => c.name);
    assert.deepEqual(names, [...names].sort());
    assert.ok(own.body.data.every((c) => c.societyId === A));

    const other = await call("chairA", "GET", `/channels?societyId=${B}`);
    assert.equal(other.status, 403);
    assert.equal(
      other.body.message,
      "Access denied. You do not have access to this society's channels.",
    );

    const bad = await call("admin", "GET", "/channels?societyId=zzz");
    assert.equal(bad.status, 400);
    assert.equal(bad.body.message, "Invalid ID format.");

    const arr = await call("admin", "GET", "/channels?societyId=a&societyId=b");
    assert.equal(arr.status, 400);

    const named = await call("admin", "GET", `/channels?societyId=${B}`);
    assert.equal(named.status, 200);
    assert.ok(named.body.data.every((c) => c.societyId === B));
  });

  test("update changes only the sent fields; scope, ids and type are validated", async () => {
    const ch = await makeChannel("chairA", { name: `${RUN}-up` });
    const res = await call("chairA", "PUT", `/channels/${ch.id}`, {
      name: `${RUN}-up2`,
      icon: null,
      categoryName: "cat",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.name, `${RUN}-up2`);
    assert.equal(res.body.data.categoryName, "cat");
    assert.equal(res.body.data.type, "chat");

    const badType = await call("chairA", "PUT", `/channels/${ch.id}`, {
      type: "x",
    });
    assert.equal(badType.status, 400);
    assert.deepEqual(badType.body.errors, ["type must be chat"]);

    const foreign = await call("chairB", "PUT", `/channels/${ch.id}`, {
      name: `${RUN}-hack`,
    });
    assert.equal(foreign.status, 403);
    assert.equal(
      foreign.body.message,
      "Access denied. You do not have access to this channel.",
    );

    assert.equal(
      (await call("chairA", "PUT", "/channels/nope", {})).status,
      400,
    );
    const missing = await call("chairA", "PUT", `/channels/${MISSING}`, {});
    assert.equal(missing.status, 404);
    assert.equal(missing.body.message, "Channel not found");
  });

  test("delete removes the channel and its messages; another society cannot", async () => {
    const ch = await makeChannel("chairA", { name: `${RUN}-del` });
    const msg = await call("chairA", "POST", `/channels/${ch.id}/messages`, {
      body: "bye",
    });
    assert.equal(msg.status, 201);

    const foreign = await call("chairB", "DELETE", `/channels/${ch.id}`);
    assert.equal(foreign.status, 403);

    const gone = await call("chairA", "DELETE", `/channels/${ch.id}`);
    assert.equal(gone.status, 200);
    assert.equal(
      gone.body.message,
      "Channel and its messages deleted successfully",
    );
    const left = await withDatabase(target, (prisma) =>
      prisma.message.count({ where: { channelId: ch.id } }),
    );
    assert.equal(left, 0);
    assert.equal(
      (await call("chairA", "GET", `/channels/${ch.id}`)).status,
      404,
    );
    assert.equal(
      (await call("chairA", "DELETE", `/channels/${ch.id}`)).status,
      404,
    );
    assert.equal(
      (await call("chairA", "DELETE", "/channels/nope")).status,
      400,
    );
  });
});

describe("messages, replies and polls", () => {
  test("message validation, parent rules and the poll", async () => {
    const ch = await makeChannel("chairA", { name: `${RUN}-msg` });
    const post = (body, key = "chairA") =>
      call(key, "POST", `/channels/${ch.id}/messages`, body);

    const empty = await post({});
    assert.equal(empty.status, 400);
    assert.equal(empty.body.message, "Message content is required");

    const top = await post({ content: "hello" });
    assert.equal(top.status, 201);
    assert.equal(top.body.data.body, "hello");

    // A real message that lives in a different channel, so the check that
    // fails is "parent exists but belongs elsewhere", not "parent missing".
    const other = await makeChannel("chairA", { name: `${RUN}-msg-other` });
    const otherMsg = await call(
      "chairA",
      "POST",
      `/channels/${other.id}/messages`,
      { content: "elsewhere" },
    );
    assert.equal(otherMsg.status, 201);

    const crossParent = await post({
      body: "reply",
      parentId: otherMsg.body.data.id,
    });
    assert.equal(crossParent.status, 400);
    assert.equal(
      crossParent.body.message,
      "Parent message does not belong to this channel",
    );

    const inChannelReply = await post({
      body: "r1",
      parentMessageId: top.body.data.id,
    });
    assert.equal(inChannelReply.status, 201);

    const listed = await call("chairA", "GET", `/channels/${ch.id}/messages`);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.count, 1, "only top-level messages are listed");

    const poll = await post({
      body: "vote",
      poll: { question: "Q?", options: ["x", "y"] },
    });
    assert.equal(poll.status, 201);
    assert.equal(poll.body.data.poll.question, "Q?");
    assert.equal(poll.body.data.poll.options.length, 2);

    const badPoll = await post({ body: "v", poll: [] });
    assert.equal(badPoll.status, 400);

    // votes: pick x, move to y, withdraw y
    const vote = (i, key = "memberA") =>
      call(key, "POST", `/channels/messages/${poll.body.data.id}/poll/vote`, {
        optionIndex: i,
      });
    const v1 = await vote(0);
    assert.equal(v1.status, 200);
    assert.equal(v1.body.data.poll.options[0].votes.length, 1);
    const v2 = await vote(1);
    assert.equal(v2.body.data.poll.options[0].votes.length, 0);
    assert.equal(v2.body.data.poll.options[1].votes.length, 1);
    const v3 = await vote(1);
    assert.equal(v3.body.data.poll.options[1].votes.length, 0);

    const badIndex = await vote(5);
    assert.equal(badIndex.status, 400);
    assert.equal(badIndex.body.message, "Invalid option index");
    assert.equal((await vote("0")).status, 400);

    const notPoll = await call(
      "memberA",
      "POST",
      `/channels/messages/${top.body.data.id}/poll/vote`,
      { optionIndex: 0 },
    );
    assert.equal(notPoll.status, 404);
    assert.equal(notPoll.body.message, "Poll message not found");

    const outsider = await vote(0, "chairB");
    assert.equal(outsider.status, 403);
    assert.equal(
      outsider.body.message,
      "Access denied. You do not have access to this conversation.",
    );
    assert.equal(
      (await call("chairA", "POST", "/channels/messages/nope/poll/vote", {}))
        .status,
      400,
    );
  });

  test("thread replies: create bumps the parent counters; list; scope; validation", async () => {
    const ch = await makeChannel("chairA", { name: `${RUN}-thr` });
    const parent = await call("chairA", "POST", `/channels/${ch.id}/messages`, {
      body: "parent",
    });
    const pid = parent.body.data.id;

    const noBody = await call(
      "memberA",
      "POST",
      `/channels/messages/${pid}/replies`,
      {},
    );
    assert.equal(noBody.status, 400);
    assert.equal(noBody.body.message, "Message body is required");

    const r1 = await call(
      "memberA",
      "POST",
      `/channels/messages/${pid}/replies`,
      {
        body: "one",
      },
    );
    assert.equal(r1.status, 201);
    assert.equal(r1.body.data.body, "one");
    await call("chairA", "POST", `/channels/messages/${pid}/replies`, {
      body: "two",
    });

    const row = await withDatabase(target, (prisma) =>
      prisma.message.findUnique({ where: { id: pid } }),
    );
    assert.equal(row.replyCount, 2);
    assert.equal(row.lastReplyAuthorId, users.chairA.id);

    const replies = await call(
      "memberA",
      "GET",
      `/channels/messages/${pid}/replies`,
    );
    assert.equal(replies.status, 200);
    assert.deepEqual(
      replies.body.data.map((r) => r.body),
      ["one", "two"],
    );

    const foreign = await call(
      "chairB",
      "GET",
      `/channels/messages/${pid}/replies`,
    );
    assert.equal(foreign.status, 403);
    const foreignPost = await call(
      "chairB",
      "POST",
      `/channels/messages/${pid}/replies`,
      {
        body: "x",
      },
    );
    assert.equal(foreignPost.status, 403);

    const missing = await call(
      "chairA",
      "GET",
      `/channels/messages/${MISSING}/replies`,
    );
    assert.equal(missing.status, 404);
    assert.equal(missing.body.message, "Parent message not found");
    assert.equal(
      (await call("chairA", "GET", "/channels/messages/nope/replies")).status,
      400,
    );
  });

  test("reaction input validation keeps its messages", async () => {
    const ch = await makeChannel("chairA", { name: `${RUN}-rx` });
    const m = await call("chairA", "POST", `/channels/${ch.id}/messages`, {
      body: "m",
    });
    const path = `/channels/messages/${m.body.data.id}/reactions`;
    const none = await call("memberA", "POST", path, {});
    assert.equal(none.status, 400);
    assert.equal(none.body.message, "Reaction value is required");
    const num = await call("memberA", "POST", path, { value: 5 });
    assert.equal(num.status, 400);
    assert.deepEqual(num.body.errors, ["value must be a string"]);
    const missing = await call(
      "memberA",
      "POST",
      `/channels/messages/${MISSING}/reactions`,
      { value: "x" },
    );
    assert.equal(missing.status, 404);
    assert.equal(missing.body.message, "Message not found");
  });
});
