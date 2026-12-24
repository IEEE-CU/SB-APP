"use strict";

/**
 * Gate 2 (docs/todo.md): every multi-row write is one database transaction.
 *
 * For each operation that changes state and writes an audit row, this test makes the
 * AUDIT insert fail (a trigger on audit_logs raises an error for that one action) and then
 * proves:
 *   1. the request fails (5xx), and
 *   2. NOTHING else was written: the state change is rolled back with the audit row, and
 *   3. with the trigger removed the same request succeeds (positive control), so the failure
 *      in step 1 really came from the forced audit failure and not from a bad request.
 *
 * A system that wrote the state change first and the audit row second would fail step 2.
 * Real HTTP, real database, real transactions: nothing is mocked.
 */

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { withVersion } = require("./helpers/approval");
const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");
const { ensurePermission } = require("./helpers/db");

const target = requireHarnessTarget();
const { request } = createSession(target);
const { users, societies } = target.ready.fixtures;
const A = societies.A.id;
const RUN = Date.now();

const FAIL_FN = "it_fail_audit";
const TRIGGER = "it_force_audit_fail";

/** Makes inserting an audit row with this action raise an error. */
const breakAudit = (action) =>
  withDatabase(target, async (prisma) => {
    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION ${FAIL_FN}() RETURNS trigger AS $$
      BEGIN
        IF NEW.action = TG_ARGV[0] THEN
          RAISE EXCEPTION 'forced audit failure';
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe(
      `DROP TRIGGER IF EXISTS ${TRIGGER} ON audit_logs`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER ${TRIGGER} BEFORE INSERT ON audit_logs
         FOR EACH ROW EXECUTE FUNCTION ${FAIL_FN}('${action}')`,
    );
  });
const repairAudit = () =>
  withDatabase(target, (prisma) =>
    prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${TRIGGER} ON audit_logs`),
  );

const db = (fn) => withDatabase(target, fn);
const auditCount = (action) =>
  db((p) => p.auditLog.count({ where: { action } }));

/**
 * Runs `attempt` with the audit action broken, checks the failure and the rollback via
 * `unchanged`, then repairs the trigger and checks the same request now succeeds.
 */
async function assertAtomic({
  action,
  attempt,
  snapshot,
  expectSuccess = [200, 201],
}) {
  const before = await snapshot();
  const auditsBefore = await auditCount(action);

  await breakAudit(action);
  let failed;
  try {
    failed = await attempt();
  } finally {
    await repairAudit();
  }

  assert.ok(
    failed.status >= 500,
    `expected a server error, got ${failed.status}: ${failed.text.slice(0, 200)}`,
  );
  assert.deepEqual(
    await snapshot(),
    before,
    "state changed although the audit write failed",
  );
  assert.equal(await auditCount(action), auditsBefore, "an audit row was kept");

  const ok = await attempt();
  assert.ok(
    expectSuccess.includes(ok.status),
    `positive control failed: ${ok.status} ${ok.text.slice(0, 200)}`,
  );
  assert.equal(
    await auditCount(action),
    auditsBefore + 1,
    "the successful run wrote exactly one audit row",
  );
  return ok;
}

const admin = async (method, route, body) =>
  request("admin", method, route, {
    body: await withVersion(
      method,
      route,
      body,
      async (path) => (await request("admin", "GET", path)).body,
    ),
  });

let pendingForApprove;
let pendingForReject;
let approvedForReverse;
let pendingForEdit;
let pendingForDelete;

before(async () => {
  await db(async (prisma) => {
    for (const action of ["view", "create", "edit", "delete", "approve"]) {
      await ensurePermission(prisma, `finance:${action}`);
    }
    // Created before any request is made: the permission resolver caches each user's set briefly.
    await ensurePermission(prisma, "roles_access:create");
    await ensurePermission(prisma, "events:export");
  });
  const mk = async () => {
    const res = await admin("POST", "/transactions", {
      societyId: A,
      type: "EXPENSE",
      amount: 10,
      category: "Atomicity",
      description: `atomicity-${RUN}`,
    });
    assert.equal(res.status, 201, res.text.slice(0, 200));
    return res.body.data.id;
  };
  pendingForApprove = await mk();
  pendingForReject = await mk();
  pendingForEdit = await mk();
  pendingForDelete = await mk();
  const toApprove = await mk();
  const approved = await admin("PATCH", `/transactions/${toApprove}/approve`);
  assert.equal(approved.status, 200, approved.text.slice(0, 200));
  approvedForReverse = toApprove;
});

after(async () => {
  await repairAudit();
  await db((p) => p.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${FAIL_FN}()`));
});

describe("finance: the change and its audit row commit together", () => {
  const txRow = (id) =>
    db((p) =>
      p.transaction.findUnique({
        where: { id },
        select: {
          approvalStatus: true,
          decidedById: true,
          approvedById: true,
          decidedAt: true,
        },
      }),
    );

  test("creating a transaction", async () => {
    await assertAtomic({
      action: "finance_transaction_created",
      snapshot: () => db((p) => p.transaction.count()),
      attempt: () =>
        admin("POST", "/transactions", {
          societyId: A,
          type: "INCOME",
          amount: 5,
          category: "Atomicity",
          description: `create-${RUN}`,
        }),
    });
  });

  test("approving a transaction", async () => {
    await assertAtomic({
      action: "finance_transaction_approved",
      snapshot: () => txRow(pendingForApprove),
      attempt: () =>
        admin("PATCH", `/transactions/${pendingForApprove}/approve`),
    });
    assert.equal((await txRow(pendingForApprove)).approvalStatus, "APPROVED");
  });

  test("rejecting a transaction", async () => {
    await assertAtomic({
      action: "finance_transaction_rejected",
      snapshot: () => txRow(pendingForReject),
      attempt: () => admin("PATCH", `/transactions/${pendingForReject}/reject`),
    });
  });

  test("editing a pending transaction", async () => {
    const stored = () =>
      db((p) =>
        p.transaction.findUnique({
          where: { id: pendingForEdit },
          select: { description: true, amount: true },
        }),
      );
    await assertAtomic({
      action: "finance_transaction_edited",
      snapshot: stored,
      attempt: () =>
        admin("PUT", `/transactions/${pendingForEdit}`, {
          description: `edited-${RUN}`,
        }),
    });
    assert.equal((await stored()).description, `edited-${RUN}`);
  });

  test("deleting a pending transaction", async () => {
    const exists = () =>
      db((p) => p.transaction.count({ where: { id: pendingForDelete } }));
    await assertAtomic({
      action: "finance_transaction_deleted",
      snapshot: exists,
      attempt: () => admin("DELETE", `/transactions/${pendingForDelete}`),
    });
    assert.equal(await exists(), 0);
  });

  test("creating a reversal", async () => {
    await assertAtomic({
      action: "finance_transaction_reversal_created",
      snapshot: () =>
        db((p) =>
          p.transaction.count({ where: { reversalOfId: approvedForReverse } }),
        ),
      attempt: () =>
        admin("POST", `/transactions/${approvedForReverse}/reverse`, {
          reason: "atomicity",
        }),
    });
  });
});

describe("RBAC: role and permission changes commit together with their audit row", () => {
  let targetUserId;
  before(async () => {
    const res = await target.registerAccount({
      name: "Atomicity Target",
      email: `atomicity-target-${RUN}@integration.test`,
      password: "Integration-Test-Pw-2026!",
    });
    targetUserId = (await res.json()).data.user.id;
  });
  after(async () => {
    await db(async (p) => {
      await p.appointment.deleteMany({ where: { userId: targetUserId } });
      await p.user.deleteMany({ where: { id: targetUserId } });
    });
  });

  const appointmentsOf = () =>
    db((p) =>
      p.appointment.findMany({
        where: { userId: targetUserId },
        select: { roleId: true, status: true, termEnd: true },
        orderBy: { createdAt: "asc" },
      }),
    );

  test("assigning a role ends the old appointment and creates the new one, or neither", async () => {
    // Give the person an existing appointment so "ending the old one" is observable.
    await admin("PUT", `/user-roles/${targetUserId}`, {
      role: "ieee_member",
      societyId: A,
    });
    await assertAtomic({
      action: "role_assignment",
      snapshot: appointmentsOf,
      attempt: () =>
        admin("PUT", `/user-roles/${targetUserId}`, {
          role: "society_chair",
          societyId: A,
        }),
    });
    const rows = await appointmentsOf();
    assert.equal(
      rows.filter((r) => r.status === "approved").length,
      1,
      "exactly one active appointment",
    );
  });

  test("proposing an appointment", async () => {
    await assertAtomic({
      action: "appointment",
      snapshot: appointmentsOf,
      attempt: () =>
        admin("POST", "/appointments", {
          userId: targetUserId,
          role: "ieee_member",
          societyId: A,
        }),
    });
  });

  test("creating a role", async () => {
    const name = `atomic-role-${RUN}`;
    await assertAtomic({
      action: "role_created",
      snapshot: () => db((p) => p.role.count({ where: { name } })),
      attempt: () =>
        admin("POST", "/roles", {
          name,
          displayName: "Atomic",
          level: "member",
          scope: "society",
        }),
    });
  });

  test("changing the permission matrix", async () => {
    const readLevel = () =>
      db(async (p) => {
        const role = await p.role.findUnique({
          where: { name: "ieee_member" },
        });
        const perm = await p.permission.findUnique({
          where: { key: "events:export" },
        });
        const row = await p.rolePermission.findUnique({
          where: {
            roleId_permissionId: { roleId: role.id, permissionId: perm.id },
          },
        });
        return row ? row.accessLevel : null;
      });
    await assertAtomic({
      action: "role_permission_updated",
      snapshot: readLevel,
      attempt: () =>
        admin("POST", "/role-permissions", {
          role: "ieee_member",
          permission: "events:export",
          accessLevel: "full",
        }),
    });
    assert.equal(await readLevel(), "full");
  });
});

describe("row locks: simultaneous writers run one after the other", () => {
  test("two role assignments for one person leave exactly one active appointment", async () => {
    const res = await target.registerAccount({
      name: "Lock Race Target",
      email: `lock-race-${RUN}@integration.test`,
      password: "Integration-Test-Pw-2026!",
    });
    const userId = (await res.json()).data.user.id;
    try {
      const results = await Promise.all(
        ["ieee_member", "society_chair", "ieee_member", "society_chair"].map(
          (role) =>
            admin("PUT", `/user-roles/${userId}`, { role, societyId: A }),
        ),
      );
      for (const r of results)
        assert.equal(r.status, 200, r.text.slice(0, 160));
      const active = await db((p) =>
        p.appointment.count({ where: { userId, status: { not: "ended" } } }),
      );
      assert.equal(active, 1, "exactly one appointment is left active");
    } finally {
      await db(async (p) => {
        await p.appointment.deleteMany({ where: { userId } });
        await p.user.deleteMany({ where: { id: userId } });
      });
    }
  });

  test("simultaneous office-bearer list replacements end as one whole list, never a mix", async () => {
    const list = (tag) =>
      [1, 2, 3].map((n) => ({
        name: `${tag} ${n} ${RUN}`,
        position: `${tag} role ${n}`,
        email: `${tag.toLowerCase()}${n}-${RUN}@integration.test`,
      }));
    const tags = ["Alpha", "Bravo", "Charlie", "Delta"];
    const results = await Promise.all(
      tags.map((tag) =>
        admin("PUT", `/societies/${A}/office-bearers`, {
          officeBearers: list(tag),
        }),
      ),
    );
    for (const r of results) assert.equal(r.status, 200, r.text.slice(0, 160));
    const names = (
      await db((p) =>
        p.officeBearer.findMany({
          where: { societyId: A },
          select: { name: true },
        }),
      )
    ).map((r) => r.name);
    assert.equal(names.length, 3, names.join(","));
    const winners = tags.filter((tag) => names.every((n) => n.startsWith(tag)));
    assert.equal(winners.length, 1, `a mix of lists: ${names.join(",")}`);
  });
});

describe("finance delete: the audit entry describes the row that was removed", () => {
  test("an edit that commits while the delete waits is what the audit records", async () => {
    const created = await admin("POST", "/transactions", {
      societyId: A,
      type: "EXPENSE",
      amount: 10,
      category: "StaleAudit",
      description: `stale-audit-${RUN}`,
    });
    assert.equal(created.status, 201, created.text.slice(0, 200));
    const id = created.body.data.id;

    let release;
    const gate = new Promise((resolve) => (release = resolve));
    let held;
    const holder = withDatabase(target, (prisma) =>
      prisma.$transaction(
        async (tx) => {
          await tx.$queryRawUnsafe(
            `SELECT id FROM transactions WHERE id = $1::uuid FOR UPDATE`,
            id,
          );
          await tx.transaction.update({
            where: { id },
            data: { amount: "77.00", category: "StaleAuditEdited" },
          });
          held();
          await gate;
        },
        { timeout: 20000 },
      ),
    );
    await new Promise((resolve) => (held = resolve));

    // The delete reads the OLD row, then blocks on the row lock until the edit commits.
    const deleting = admin("DELETE", `/transactions/${id}`);
    // Release only once the DELETE is really queued behind the row lock, i.e. after it
    // has read the old row.
    let queued = false;
    for (let i = 0; i < 100 && !queued; i += 1) {
      const rows = await db((p) =>
        p.$queryRawUnsafe(
          `SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE wait_event_type = 'Lock' AND query ILIKE '%FROM transactions%FOR UPDATE%'`,
        ),
      );
      queued = rows[0].n > 0;
      if (!queued) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(queued, "the DELETE never queued behind the row lock");
    release();
    await holder;
    const res = await deleting;
    assert.equal(res.status, 200, res.text.slice(0, 200));

    const rows = await db((p) =>
      p.auditLog.findMany({ where: { action: "finance_transaction_deleted" } }),
    );
    const mine = rows.find((r) => r.details?.metadata?.transactionId === id);
    assert.ok(mine, "the delete wrote an audit row");
    assert.equal(
      mine.details.metadata.amount,
      "77",
      "audit shows the edited amount",
    );
    assert.equal(mine.details.metadata.category, "StaleAuditEdited");
  });
});

describe("societies: a term and its audit row commit together", () => {
  test("creating a society term", async () => {
    const year = `ATOM-${RUN}`;
    await assertAtomic({
      action: "CREATE_SOCIETY_TERM",
      snapshot: () =>
        db((p) =>
          p.societyTerm.count({ where: { societyId: A, academicYear: year } }),
        ),
      attempt: () =>
        admin("POST", `/societies/${A}/terms`, { academicYear: year }),
    });
  });

  test("the chair user fixture is untouched by all of the above", async () => {
    const chair = await db((p) =>
      p.appointment.count({
        where: { userId: users.chairA.id, status: "approved" },
      }),
    );
    assert.equal(chair, 1);
  });
});
