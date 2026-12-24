"use strict";

/**
 * The channel whiteboard over WebSocket: who may read and draw, what may be stored, and that
 * drawings are saved and relayed.
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { requireHarnessTarget } = require("./helpers/target");
const { createSession } = require("./helpers/session");
const { createSocketTracker } = require("./helpers/socket-client");

const target = requireHarnessTarget();
const session = createSession(target);
const tracker = createSocketTracker();
const { societies } = target.ready.fixtures;
let channelId;

before(async () => {
  const res = await session.request("chairA", "POST", "/channels", {
    body: { name: `canvas-${Date.now()}`, societyId: societies.A.id },
  });
  assert.equal(res.status, 201, res.text.slice(0, 200));
  channelId = res.body.data.id;
});
after(async () => {
  tracker.closeAll();
  if (channelId)
    await session.request("admin", "DELETE", `/channels/${channelId}`);
});

async function connectAs(userKey) {
  const result = await tracker.connect(target.baseUrl, {
    token: await session.tokenFor(userKey),
  });
  assert.equal(result.ok, true, result.error);
  return result.client;
}

const element = (over = {}) => ({
  id: randomUUID(),
  type: "rectangle",
  x: 1,
  y: 2,
  width: 30,
  height: 40,
  color: "#3b82f6",
  strokeWidth: 2,
  ...over,
});

describe("whiteboard", () => {
  test("a drawing is saved, relayed to the room, and removable", async () => {
    const chair = await connectAs("chairA");
    const other = await connectAs("chairA");
    const ack = (client, event, body = {}) =>
      client.emitWithAck(event, { channelId, ...body });
    assert.equal((await ack(chair, "canvas:join")).success, true);
    await ack(other, "canvas:join");

    const drawn = element({ extra: "dropped" });
    const mark = other.mark();
    assert.equal(
      (await ack(chair, "canvas:add", { element: drawn })).success,
      true,
    );
    const relayed = await other.waitFor("canvas:added", () => true, 3000, mark);
    assert.equal(relayed.element.id, drawn.id);

    const saved = (await ack(other, "canvas:join")).elements;
    assert.equal(saved.length, 1);
    assert.equal(saved[0].extra, undefined);

    assert.equal(
      (await ack(chair, "canvas:remove", { id: drawn.id })).success,
      true,
    );
    assert.equal((await ack(chair, "canvas:join")).elements.length, 0);
  });

  test("only the author, or someone who may clear, can erase a drawing", async () => {
    const chair = await connectAs("chairA");
    const member = await connectAs("memberA");
    const theirs = element();
    const mine = element();
    const send = (client, event, body) =>
      client.emitWithAck(event, { channelId, ...body });
    assert.equal(
      (await send(chair, "canvas:add", { element: theirs })).success,
      true,
    );
    assert.equal(
      (await send(member, "canvas:add", { element: mine })).success,
      true,
    );
    assert.equal(
      (await send(member, "canvas:remove", { id: theirs.id })).success,
      false,
    );
    assert.equal(
      (await send(member, "canvas:remove", { id: mine.id })).success,
      true,
    );
    assert.equal(
      (await send(chair, "canvas:remove", { id: theirs.id })).success,
      true,
    );
  });

  test("additions arriving together cannot pass the board limit", async () => {
    const chair = await connectAs("chairA");
    await chair.emitWithAck("canvas:clear", { channelId });
    // 11 of these fit under the byte limit; 20 are sent at once
    const picture = `data:image/png;base64,${"A".repeat(260_000)}`;
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        chair.emitWithAck("canvas:add", {
          channelId,
          element: element({ type: "image", imageUrl: picture }),
        }),
      ),
    );
    assert.equal(results.filter((r) => r.success).length, 11);
    await chair.emitWithAck("canvas:clear", { channelId });
  });

  test("another society can neither read nor draw, and remote images are refused", async () => {
    const chair = await connectAs("chairA");
    const outsider = await connectAs("chairB");
    for (const [event, body] of [
      ["canvas:join", {}],
      ["canvas:add", { element: element() }],
      ["canvas:clear", {}],
    ])
      assert.deepEqual(
        await outsider.emitWithAck(event, { channelId, ...body }),
        { success: false },
        event,
      );

    for (const bad of [
      element({ type: "image", imageUrl: "https://example.com/a.png" }),
      element({ color: "red" }),
      element({ x: "1" }),
      element({ id: "not-an-id" }),
    ])
      assert.equal(
        (await chair.emitWithAck("canvas:add", { channelId, element: bad }))
          .success,
        false,
      );
    assert.equal(
      (await chair.emitWithAck("canvas:join", { channelId })).elements.length,
      0,
    );
  });
});
