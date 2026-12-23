"use strict";

/**
 * Characterization of /events CRUD, written against the route code BEFORE it
 * was split into route + service. It pins the observable behavior (status,
 * body shape, side effects in the database) so the refactor can be proven to
 * change nothing.
 *
 * Registration endpoints are covered by event-registrations.integration.test.js.
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");
const { startOfToday } = require("../../src/utils/branchDay");

const target = requireHarnessTarget();
const session = createSession(target);
const { societies } = target.ready.fixtures;

const RUN = Date.now();
const TAG = `crud-${RUN}`;
const MISSING = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f";
const created = [];

// Columns the event table requires; tests override what they care about.
const BASE = {
  date: "2026-03-01T10:00:00Z",
  type: "Workshop",
  participants: 5,
  description: "Characterization event",
};
const speaker = (name) => ({
  name,
  designation: "Dr",
  organization: "Org",
  presentationTitle: "Talk",
});
const full = (body) => ({ ...BASE, ...body });

const req = (user, method, route, body) =>
  session.request(user, method, route, body === undefined ? {} : { body });

async function createAs(user, body) {
  const res = await req(user, "POST", "/events", full(body));
  if (res.status === 201) created.push(res.body.data.id || res.body.data._id);
  return res;
}
const rowCount = (where) =>
  withDatabase(target, (prisma) => prisma.event.count({ where }));
const idOf = (e) => e.id || e._id;

after(async () => {
  await withDatabase(target, (prisma) =>
    prisma.event.deleteMany({ where: { title: { startsWith: TAG } } }),
  );
});

describe("create", () => {
  test("chair creates an event in own society with images and speakers", async () => {
    const res = await createAs("chairA", {
      title: `${TAG} full`,
      date: "2026-03-01T10:00:00Z",
      type: "Workshop",
      participants: "25",
      images: ["https://img.test/1.png", "https://img.test/2.png"],
      speakers: [speaker("Spk One"), speaker("Spk Two")],
    });
    assert.equal(res.status, 201, res.text.slice(0, 300));
    const e = res.body.data;
    assert.equal(e.eventType, "Workshop");
    assert.equal(e.participants, 25);
    assert.equal(String(e.societyId.id || e.societyId._id), societies.A.id);
    assert.deepEqual(e.images, [
      "https://img.test/1.png",
      "https://img.test/2.png",
    ]);
    assert.deepEqual(
      e.speakers.map((s) => s.name),
      ["Spk One", "Spk Two"],
    );
  });

  test("admin must name a society; unknown society is 404; malformed is 400", async () => {
    const none = await req(
      "admin",
      "POST",
      "/events",
      full({ title: `${TAG} x` }),
    );
    assert.equal(none.status, 400);
    assert.equal(none.body.message, "Society ID is required");

    const bad = await req(
      "admin",
      "POST",
      "/events",
      full({
        title: `${TAG} x`,
        societyId: "nope",
      }),
    );
    assert.equal(bad.status, 400);
    assert.equal(bad.body.message, "Invalid ID format.");

    const missing = await req(
      "admin",
      "POST",
      "/events",
      full({
        title: `${TAG} x`,
        societyId: MISSING,
      }),
    );
    assert.equal(missing.status, 404);
    assert.equal(missing.body.message, "Society not found.");
    assert.equal(await rowCount({ title: `${TAG} x` }), 0);
  });

  test("list fields must be lists and nothing is stored", async () => {
    const a = await req("chairA", "POST", "/events", {
      title: `${TAG} bad1`,
      images: "x",
    });
    assert.equal(a.status, 400);
    assert.equal(a.body.message, "images must be a list");
    const b = await req("chairA", "POST", "/events", {
      title: `${TAG} bad2`,
      images: [1],
    });
    assert.equal(b.body.message, "images must be a list of URLs");
    const c = await req("chairA", "POST", "/events", {
      title: `${TAG} bad3`,
      speakers: {},
    });
    assert.equal(c.body.message, "speakers must be a list");
    assert.equal(await rowCount({ title: { startsWith: `${TAG} bad` } }), 0);
  });

  test("member without events:create and anonymous caller are refused", async () => {
    const m = await req("memberA", "POST", "/events", { title: `${TAG} m` });
    assert.ok([401, 403].includes(m.status), String(m.status));
    const anon = await session.request(null, "POST", "/events", {
      body: { title: `${TAG} anon` },
    });
    assert.equal(anon.status, 401);
    assert.equal(
      await rowCount({ title: { in: [`${TAG} m`, `${TAG} anon`] } }),
      0,
    );
  });
});

describe("update, delete, speakers", () => {
  let evA;
  let evB;
  before(async () => {
    evA = idOf((await createAs("chairA", { title: `${TAG} upd A` })).body.data);
    evB = idOf((await createAs("chairB", { title: `${TAG} upd B` })).body.data);
  });

  test("PUT writes only the fields sent and replaces lists", async () => {
    const first = await req("chairA", "PUT", `/events/${evA}`, {
      venue: "Hall 1",
      images: ["https://img.test/a.png"],
      speakers: [speaker("S1")],
    });
    assert.equal(first.status, 200, first.text.slice(0, 300));
    assert.equal(first.body.data.venue, "Hall 1");
    assert.equal(first.body.data.title, `${TAG} upd A`);
    assert.deepEqual(first.body.data.images, ["https://img.test/a.png"]);

    const second = await req("chairA", "PATCH", `/events/${evA}`, {
      type: "Seminar",
      images: [],
    });
    assert.equal(second.status, 200);
    assert.equal(second.body.data.eventType, "Seminar");
    assert.deepEqual(second.body.data.images, []);
    assert.equal(second.body.data.speakers.length, 1, "speakers untouched");
    assert.equal(second.body.data.venue, "Hall 1", "venue untouched");
  });

  test("invalid list on update is 400 and changes nothing", async () => {
    const res = await req("chairA", "PUT", `/events/${evA}`, {
      venue: "Changed",
      speakers: "x",
    });
    assert.equal(res.status, 400);
    const row = await withDatabase(target, (p) =>
      p.event.findUnique({ where: { id: evA } }),
    );
    assert.equal(row.venue, "Hall 1");
  });

  test("other society's event is 403 for update, speaker add and delete", async () => {
    const put = await req("chairA", "PUT", `/events/${evB}`, { venue: "X" });
    assert.equal(put.status, 403);
    assert.equal(put.body.message, "Access restricted to your own society");
    const spk = await req(
      "chairA",
      "POST",
      `/events/${evB}/speakers`,
      speaker("Intruder"),
    );
    assert.equal(spk.status, 403);
    const del = await req("chairA", "DELETE", `/events/${evB}`);
    assert.equal(del.status, 403);
    assert.equal(await rowCount({ id: evB }), 1);
  });

  test("missing and malformed ids", async () => {
    assert.equal(
      (await req("admin", "PUT", `/events/${MISSING}`, {})).status,
      404,
    );
    assert.equal((await req("admin", "PUT", "/events/zzz", {})).status, 400);
    assert.equal(
      (await req("admin", "DELETE", `/events/${MISSING}`)).status,
      404,
    );
    assert.equal((await req("admin", "GET", `/events/${MISSING}`)).status, 404);
    assert.equal((await req("admin", "GET", "/events/zzz")).status, 400);
  });

  test("speaker add appends and returns the full list", async () => {
    const res = await req(
      "chairA",
      "POST",
      `/events/${evA}/speakers`,
      speaker("Added"),
    );
    assert.equal(res.status, 201, res.text.slice(0, 300));
    assert.deepEqual(
      res.body.data.map((s) => s.name),
      ["S1", "Added"],
    );
  });

  test("admin can edit another society's event; delete removes the event", async () => {
    const put = await req("admin", "PUT", `/events/${evB}`, {
      venue: "Admin set",
    });
    assert.equal(put.status, 200);
    const del = await req("chairB", "DELETE", `/events/${evB}`);
    assert.equal(del.status, 200);
    assert.equal(del.body.message, "Event deleted");
    assert.equal(await rowCount({ id: evB }), 0);
    assert.equal((await req("chairB", "GET", `/events/${evB}`)).status, 404);
  });
});

describe("read and list", () => {
  let evA;
  let evB;
  before(async () => {
    evA = idOf(
      (
        await createAs("chairA", {
          title: `${TAG} list A`,
          date: "2026-05-10T00:00:00Z",
          type: "Seminar",
        })
      ).body.data,
    );
    evB = idOf(
      (
        await createAs("chairB", {
          title: `${TAG} list B`,
          date: "2026-05-20T00:00:00Z",
          type: "Seminar",
        })
      ).body.data,
    );
  });

  const titles = (res) => res.body.data.map((e) => e.title);

  test("a member sees own society's events but not another society's", async () => {
    const list = await req("memberA", "GET", "/events?limit=100");
    assert.equal(list.status, 200);
    assert.ok(titles(list).includes(`${TAG} list A`));
    assert.ok(!titles(list).includes(`${TAG} list B`));
    assert.equal((await req("memberA", "GET", `/events/${evB}`)).status, 404);
    assert.equal((await req("memberA", "GET", `/events/${evA}`)).status, 200);
  });

  test("admin sees both, filters by society, type and dates, newest first", async () => {
    const all = await req(
      "admin",
      "GET",
      "/events?limit=100&eventType=Seminar",
    );
    const mine = titles(all).filter((t) => t.startsWith(`${TAG} list`));
    assert.deepEqual(mine, [`${TAG} list B`, `${TAG} list A`]);

    const bySoc = await req(
      "admin",
      "GET",
      `/events?societyId=${societies.B.id}&eventType=Seminar`,
    );
    assert.ok(titles(bySoc).includes(`${TAG} list B`));
    assert.ok(!titles(bySoc).includes(`${TAG} list A`));

    const ranged = await req(
      "admin",
      "GET",
      "/events?eventType=Seminar&startDate=2026-05-15&endDate=2026-05-31",
    );
    const r = titles(ranged).filter((t) => t.startsWith(`${TAG} list`));
    assert.deepEqual(r, [`${TAG} list B`]);
  });

  test("bad filters: invalid date 400, malformed society 400, non-string type empty", async () => {
    const d = await req("admin", "GET", "/events?startDate=notadate");
    assert.equal(d.status, 400);
    assert.equal(d.body.message, "Invalid date.");
    const s = await req("admin", "GET", "/events?societyId=nope");
    assert.equal(s.status, 400);
    const t = await req("admin", "GET", "/events?eventType[a]=1");
    assert.equal(t.status, 200);
    assert.equal(t.body.count, 0);
    assert.equal(t.body.meta.totalPages, 1);
  });

  test("pagination meta", async () => {
    const res = await req("admin", "GET", "/events?limit=1&page=2");
    assert.equal(res.status, 200);
    assert.equal(res.body.meta.page, 2);
    assert.equal(res.body.meta.limit, 1);
    assert.ok(res.body.meta.totalItems >= 2);
    assert.equal(res.body.count, res.body.data.length);
    assert.ok(res.body.data.length <= 1);
  });

  test("a user without a society sees no events", async () => {
    const res = await req("loner", "GET", "/events");
    assert.equal(res.status, 200);
    assert.equal(res.body.count, 0);
  });
});

describe("what is upcoming", () => {
  const day = (n) => new Date(startOfToday().getTime() + n * 24 * 3600 * 1000);
  const titles = (rows) =>
    rows
      .map((e) => e.title)
      .filter((title) => title.startsWith(`${TAG}-up`))
      .map((title) => title.slice(`${TAG}-up-`.length));

  before(() =>
    withDatabase(target, async (prisma) => {
      const societyId = societies.A.id;
      const event = (name, days, status = "PUBLISHED") => ({
        societyId,
        title: `${TAG}-up-${name}`,
        date: day(days),
        status,
        eventType: "Workshop",
        participants: 1,
        description: "x",
      });
      await prisma.event.createMany({
        data: [
          event("later", 5),
          event("today", 0),
          event("tomorrow", 1),
          event("yesterday", -1),
          event("cancelled", 2, "CANCELLED"),
          event("finished", 0, "COMPLETED"),
        ],
      });
      const entry = (name, date) => ({
        societyId,
        title: `${TAG}-up-${name}`,
        date,
        description: "x",
      });
      // The calendar form stores a real time: 01:00 in India is still the day before in UTC.
      const oneAm = new Date(day(0).getTime() - 4.5 * 3600 * 1000);
      await prisma.calendarEvent.createMany({
        data: [
          ...[-1, 0, 1].map((n) => entry(`day ${n}`, day(n))),
          entry("one am", oneAm),
        ],
      });
    }),
  );
  after(() =>
    withDatabase(target, (prisma) =>
      prisma.calendarEvent.deleteMany({
        where: { title: { startsWith: TAG } },
      }),
    ),
  );

  test("GET /events?upcoming=true: today first, without past, cancelled or finished", async () => {
    const all = "/events?upcoming=true&limit=100";
    const res = await req("chairA", "GET", all);
    assert.deepEqual(titles(res.body.data), ["today", "tomorrow", "later"]);
    const soonest = await req("chairA", "GET", "/events?upcoming=true&limit=1");
    assert.deepEqual(titles(soonest.body.data), ["today"]);
    const other = await req("chairB", "GET", all);
    assert.equal(other.status, 200);
    assert.deepEqual(titles(other.body.data), []);
  });

  test("both dashboards keep today's calendar entries all day", async () => {
    for (const route of [
      "/dashboard",
      `/dashboard/society/${societies.A.id}`,
    ]) {
      const res = await req("admin", "GET", route);
      assert.equal(res.status, 200, route);
      const shown = titles(res.body.data.upcomingEvents);
      assert.deepEqual(shown, ["one am", "day 0", "day 1"], route);
    }
  });
});
