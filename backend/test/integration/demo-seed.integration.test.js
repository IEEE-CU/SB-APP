"use strict";

/**
 * The development seed fills every module, in every status the screens can show, and what it
 * writes is consistent (links lead somewhere, thread counters are right).
 *
 * Own disposable database, own child process: nothing here touches the harness database.
 */

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { spawnSync } = require("child_process");
const { Client } = require("pg");
const {
  createTestDatabase,
  dropTestDatabase,
} = require("../../scripts/lib/test-db");

const BACKEND = path.resolve(__dirname, "..", "..");

describe("development seed", () => {
  let db;
  let client;
  const seed = () =>
    spawnSync(process.execPath, ["src/scripts/seed.js"], {
      cwd: BACKEND,
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        NODE_ENV: "test",
        DATABASE_URL: db.url,
        ALLOW_DESTRUCTIVE_DB_OPS: db.name,
      },
    });
  const rows = async (sql) => (await client.query(sql)).rows;
  const count = async (sql) =>
    (await rows(`SELECT count(*)::int n ${sql}`))[0].n;

  before(async () => {
    db = await createTestDatabase();
    client = new Client({ connectionString: db.url });
    await client.connect();
    // Twice: seeding again starts from a clean slate instead of failing or adding up.
    for (let i = 0; i < 2; i += 1) {
      const result = seed();
      assert.equal(result.status, 0, result.stdout + result.stderr);
    }
  });
  after(async () => {
    await client?.end();
    if (db) await dropTestDatabase(db.name);
  });

  test("every status and type has at least one row", async () => {
    for (const [table, column, type] of [
      ["events", "status", "EventStatus"],
      ["event_registrations", "status", "RegistrationStatus"],
      ["calendar_events", "status", "CalendarStatus"],
      ["projects", "status", "ProjectStatus"],
      ["projects", "category", "ProjectCategory"],
      ["project_reports", "status", "ReportStatus"],
      ["project_reports", "type", "ReportType"],
      ["transactions", "approvalStatus", "ApprovalStatus"],
      ["transactions", "type", "TransactionType"],
      ["task_statuses", "category", "TaskCategory"],
      ["tasks", "priority", "Priority"],
      ["sprints", "status", "SprintStatus"],
      ["milestones", "status", "MilestoneStatus"],
      ["channels", "type", "ChannelType"],
      ["announcements", "targetAudience", "AnnouncementAudience"],
      ["appointments", "status", "AppointmentStatus"],
    ]) {
      const missing = await rows(
        `SELECT v FROM unnest(enum_range(NULL::"${type}")) v
         WHERE v NOT IN (SELECT "${column}" FROM "${table}")`,
      ).catch((error) => assert.fail(`${table}.${column}: ${error.message}`));
      // The three registration states a person can see plus attendance; "cancelled" is a
      // deleted or hidden row in the UI, so it is not seeded.
      // "board" channels became task lists; the enum value stays behind.
      const expected =
        {
          event_registrations: [{ v: "CANCELLED" }],
          channels: [{ v: "board" }],
        }[table] || [];
      assert.deepEqual(missing, expected, `${table}.${column}`);
    }
    for (const type of [
      "announcement",
      "event",
      "report",
      "appointment",
      "assignment",
      "reply",
      "message",
      "reminder",
      "finance",
    ])
      assert.ok(await count(`FROM notifications WHERE type = '${type}'`), type);
  });

  test("every role is held by someone, apart from the junior posts", async () => {
    const unheld = await rows(
      `SELECT name FROM roles r WHERE NOT EXISTS
         (SELECT 1 FROM appointments a WHERE a."roleId" = r.id) ORDER BY name`,
    );
    assert.deepEqual(
      unheld.map((r) => r.name),
      [
        "sb_chair_elect",
        "sb_joint_secretary",
        "sb_junior_webmaster",
        "society_chair_elect",
        "society_junior_webmaster",
      ],
    );
  });

  test("notification links lead to rows that exist, under the right unit", async () => {
    const tables = {
      announcements: "announcements",
      events: "events",
      reports: "project_reports",
      channels: "channels",
      boards: "channels",
    };
    const links = await rows(
      `SELECT DISTINCT link, "societyId" FROM notifications WHERE link IS NOT NULL`,
    );
    let checked = 0;
    for (const { link, societyId } of links) {
      const dm = link.match(/^\/community\?conversation=(.+)$/);
      const [, area, id] = link.match(/^\/(\w+)\/(.+)$/) || [];
      if (!dm && !id) continue;
      const table = dm ? "conversations" : tables[area];
      assert.ok(table, link);
      const { rows: found } = await client.query(
        `SELECT "societyId" FROM "${table}" WHERE id = $1`,
        [dm ? dm[1] : id],
      );
      assert.equal(found.length, 1, link);
      assert.equal(found[0].societyId, societyId, link);
      checked += 1;
    }
    assert.ok(checked > 15, `only ${checked} links`);
    assert.ok(await count(`FROM notifications WHERE "isRead"`));
    assert.ok(await count(`FROM notifications WHERE NOT "isRead"`));
  });

  test("threads, conversations and assignments are consistent", async () => {
    const consistent = {
      "reply counters": `FROM messages p WHERE p."replyCount" <>
        (SELECT count(*) FROM messages r WHERE r."parentMessageId" = p.id)`,
      "conversation order": `FROM conversations WHERE "userOneId" >= "userTwoId"`,
      "people without a position in the unit they are registered from": `FROM event_registrations r
        JOIN events e ON e.id = r."eventId" WHERE NOT EXISTS (SELECT 1 FROM appointments a
        WHERE a."userId" = r."userId" AND a."societyId" = e."societyId" AND a.status = 'approved')`,
      "assignees outside the unit": `FROM task_assignees x JOIN tasks t ON t.id = x."taskId"
        WHERE NOT EXISTS (SELECT 1 FROM appointments a
        WHERE a."userId" = x."userId" AND a."societyId" = t."societyId" AND a.status = 'approved')`,
      "completed flag": `FROM tasks t JOIN task_statuses s ON s.id = t."statusId"
        WHERE (t."completedAt" IS NULL) = (s.category = 'done')`,
    };
    for (const [what, sql] of Object.entries(consistent))
      assert.equal(await count(sql), 0, what);
  });
});
