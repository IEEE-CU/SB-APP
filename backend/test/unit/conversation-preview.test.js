const { test } = require("node:test");
const assert = require("node:assert/strict");
const prismaPath = require.resolve("../../src/config/prisma");
const realPrisma = require(prismaPath);
const fakePrisma = {};
require.cache[prismaPath].exports = { ...realPrisma, prisma: fakePrisma };
const {
  toPlainPreview,
  toLastMessage,
  withLastMessages,
  PREVIEW_MAX_LENGTH,
} = require("../../src/utils/conversationPreview");

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("toPlainPreview prefers plainText and returns it as text", () => {
  assert.equal(toPlainPreview({ body: "<p>hi</p>", plainText: "hi" }), "hi");
});

test("toPlainPreview never returns markup, even when plainText itself holds HTML", () => {
  const out = toPlainPreview({
    body: "x",
    plainText:
      "<p>Hello <b>world</b><img src=x onerror=alert(1)><script>alert(2)</script></p>",
  });
  assert.equal(/<|>/.test(out), false, out);
  assert.ok(out.startsWith("Hello world"), out);
});

test("toPlainPreview cannot be tricked into reassembling a tag from nested fragments", () => {
  const out = toPlainPreview({
    body: "<<b>script>alert(1)<</b>/script>",
    plainText: "",
  });
  assert.equal(/<script/i.test(out), false, out);
});

test("toPlainPreview falls back to body, keeps &lt; encoded, collapses whitespace and truncates", () => {
  assert.equal(
    toPlainPreview({ body: "<div>a &amp; b\n\n  c</div>", plainText: "  " }),
    "a & b c",
  );
  assert.equal(
    toPlainPreview({ body: "1 &lt;script&gt;", plainText: "" }),
    "1 &lt;script&gt;",
  );
  const long = toPlainPreview({
    body: "x".repeat(500),
    plainText: "x".repeat(500),
  });
  assert.equal(long.length, PREVIEW_MAX_LENGTH);
  assert.equal(toPlainPreview({}), "");
});

test("toLastMessage has the shape of the frontend Message and names the author from the conversation", () => {
  const createdAt = new Date("2026-01-01T00:00:00Z");
  const conversation = {
    userOne: { id: uid(1), name: "One" },
    userTwo: { id: uid(2), name: "Two" },
  };
  const out = toLastMessage(
    {
      id: uid(9),
      conversationId: uid(5),
      authorId: uid(2),
      body: "<b>yo</b>",
      plainText: "yo",
      createdAt,
      updatedAt: createdAt,
    },
    conversation,
  );
  assert.deepEqual(out, {
    id: uid(9),
    conversationId: uid(5),
    sender: { id: uid(2), name: "Two" },
    content: "yo",
    reactions: [],
    createdAt,
    updatedAt: createdAt,
  });
});

function withFindMany(rows, run) {
  const calls = [];
  fakePrisma.$queryRaw = (query) => {
    calls.push(query);
    return Promise.resolve(rows);
  };
  return Promise.resolve(run(calls));
}

const conv = (n, extra = {}) => ({
  id: uid(n),
  ...extra,
  userOne: { id: uid(100), name: "A" },
  userTwo: { id: uid(200), name: "B" },
});

test("withLastMessages issues ONE query for any number of conversations, scoped to the given ids", async () => {
  await withFindMany([], async (calls) => {
    await withLastMessages([conv(1), conv(2), conv(3)]);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].values[0], [uid(1), uid(2), uid(3)]);
    assert.match(calls[0].sql, /DISTINCT ON \("conversationId"\)/);
    assert.match(calls[0].sql, /"parentMessageId" IS NULL/);
  });
});

test("withLastMessages attaches lastMessage only where one exists and keeps the other fields", async () => {
  const when = new Date("2026-02-02T00:00:00Z");
  const rows = [
    {
      id: uid(50),
      conversationId: uid(1),
      authorId: uid(100),
      body: "<i>hey</i>",
      plainText: "hey",
      createdAt: when,
      updatedAt: when,
    },
  ];
  await withFindMany(rows, async () => {
    const out = await withLastMessages([
      conv(1, { societyId: "S" }),
      conv(2, { societyId: "S" }),
    ]);
    assert.equal(out[0].societyId, "S");
    assert.equal(out[0].lastMessage.content, "hey");
    assert.equal(out[0].lastMessage.sender.name, "A");
    assert.equal(out[0].userOneId.name, "A");
    assert.equal("lastMessage" in out[1], false);
    assert.equal(out[1].societyId, "S");
  });
});

test("withLastMessages does not query at all for an empty list", async () => {
  await withFindMany([], async (calls) => {
    assert.deepEqual(await withLastMessages([]), []);
    assert.equal(calls.length, 0);
  });
});
