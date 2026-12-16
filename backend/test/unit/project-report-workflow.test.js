// P1-B: ProjectReport approval workflow, state guards, and report fields.
//
// Tests run the real handlers from backend/src/routes/projectReports.js with
// ProjectReport model persistence stubbed (no database or server needed), plus
// schema-level verification on the real ProjectReport Mongoose model.
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const ProjectReport = require("../../src/models/ProjectReport");
const router = require("../../src/routes/projectReports");

const SOCIETY_A = "64b7f8f2a1b2c3d4e5f60001";
const SOCIETY_B = "64b7f8f2a1b2c3d4e5f60002";
const AUTHOR_ID = "64b7f8f2a1b2c3d4e5f61001";
const REVIEWER_ID = "64b7f8f2a1b2c3d4e5f61002";
const REPORT_ID = "64b7f8f2a1b2c3d4e5f60abc";

function routeLayer(method, routePath) {
  const layer = router.stack.find(
    (l) =>
      l.route && l.route.path === routePath && l.route.methods[method] === true,
  );
  assert.ok(layer, `route ${method.toUpperCase()} ${routePath} not found`);
  return layer;
}

function routeHandler(method, routePath) {
  const stack = routeLayer(method, routePath).route.stack;
  return stack[stack.length - 1].handle;
}

function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
}

let realFindById;
let realFindByIdAndDelete;
let realCreate;
let currentReport;
let createdPayloads;
let calls;

function makeReport(overrides = {}) {
  return {
    _id: REPORT_ID,
    societyId: SOCIETY_A,
    title: "Original title",
    description: "Original description",
    status: "SUBMITTED",
    createdBy: AUTHOR_ID,
    approvedBy: null,
    approvedAt: null,
    participants: 0,
    highlights: "",
    takeaways: "",
    followUpPlan: "",
    beneficiaries: 0,
    actualAmountSpent: 0,
    async save() {
      calls.save += 1;
    },
    ...overrides,
  };
}

beforeEach(() => {
  calls = { save: 0, deleted: [] };
  createdPayloads = [];
  currentReport = makeReport();

  realFindById = ProjectReport.findById;
  realFindByIdAndDelete = ProjectReport.findByIdAndDelete;
  realCreate = ProjectReport.create;

  ProjectReport.findById = (id) => {
    const doc = id === REPORT_ID ? currentReport : null;
    const chain = {
      then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject),
      populate() {
        return chain;
      },
    };
    return chain;
  };
  ProjectReport.findByIdAndDelete = async (id) => {
    calls.deleted.push(id);
    return currentReport;
  };
  ProjectReport.create = async (payload) => {
    createdPayloads.push(payload);
    return new ProjectReport(payload);
  };
});

afterEach(() => {
  ProjectReport.findById = realFindById;
  ProjectReport.findByIdAndDelete = realFindByIdAndDelete;
  ProjectReport.create = realCreate;
});

async function invoke(
  method,
  routePath,
  user,
  { id = REPORT_ID, body = {} } = {},
) {
  const handler = routeHandler(method, routePath);
  const req = { user, params: { id }, body, query: {} };
  const res = mockRes();
  let nextError = null;
  await handler(req, res, (err) => {
    nextError = err || null;
  });
  return { res, nextError };
}

const author = { _id: AUTHOR_ID, role: "OFFICE_BEARER", societyId: SOCIETY_A };
const reviewer = {
  _id: REVIEWER_ID,
  role: "OFFICE_BEARER",
  societyId: SOCIETY_A,
};
const outsider = {
  _id: REVIEWER_ID,
  role: "OFFICE_BEARER",
  societyId: SOCIETY_B,
};
const admin = { _id: REVIEWER_ID, role: "ADMIN", societyId: null };

test("PATCH /:id rejects status APPROVED and REJECTED with 403 PERMISSION_DENIED", async () => {
  for (const status of ["APPROVED", "REJECTED"]) {
    const { res } = await invoke("patch", "/:id", author, { body: { status } });
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, "PERMISSION_DENIED");
    assert.equal(calls.save, 0);
    assert.equal(currentReport.status, "SUBMITTED");
  }
});

test("PATCH /:id rejects edits to an APPROVED report with 422 INVALID_STATE", async () => {
  currentReport = makeReport({ status: "APPROVED" });

  const { res } = await invoke("patch", "/:id", author, {
    body: { title: "Edited" },
  });

  assert.equal(res.statusCode, 422);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, "INVALID_STATE");
  assert.equal(calls.save, 0);
  assert.equal(currentReport.title, "Original title");
});

test("DELETE /:id rejects deleting an APPROVED report with 422 INVALID_STATE", async () => {
  currentReport = makeReport({ status: "APPROVED" });

  const { res } = await invoke("delete", "/:id", author);

  assert.equal(res.statusCode, 422);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, "INVALID_STATE");
  assert.deepEqual(calls.deleted, []);
});

test("POST /:id/approve mounts requirePermission('reports', 'approve') and societyAccess", () => {
  const layer = routeLayer("post", "/:id/approve");
  assert.equal(layer.route.stack.length, 3);
});

test("POST /:id/approve enforces society guard (403 for another society)", async () => {
  const { res } = await invoke("post", "/:id/approve", outsider);

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.success, false);
  assert.equal(calls.save, 0);
  assert.equal(currentReport.status, "SUBMITTED");
});

test("POST /:id/approve forbids approving your own report (403 PERMISSION_DENIED)", async () => {
  const { res } = await invoke("post", "/:id/approve", author);

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, "PERMISSION_DENIED");
  assert.equal(calls.save, 0);
  assert.equal(currentReport.status, "SUBMITTED");
});

test("POST /:id/approve rejects an already APPROVED report with 422 INVALID_STATE", async () => {
  currentReport = makeReport({ status: "APPROVED" });

  const { res } = await invoke("post", "/:id/approve", reviewer);

  assert.equal(res.statusCode, 422);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, "INVALID_STATE");
  assert.equal(calls.save, 0);
});

test("POST /:id/approve approves a peer report in the same society", async () => {
  const { res } = await invoke("post", "/:id/approve", reviewer);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(calls.save, 1);
  assert.equal(currentReport.status, "APPROVED");
  assert.equal(String(currentReport.approvedBy), REVIEWER_ID);
  assert.ok(currentReport.approvedAt instanceof Date);
});

test("POST /:id/approve allows admin to approve another user's report", async () => {
  const { res } = await invoke("post", "/:id/approve", admin);

  assert.equal(res.statusCode, 200);
  assert.equal(currentReport.status, "APPROVED");
});

test("POST / and PATCH /:id persist participants, highlights, takeaways, followUpPlan, beneficiaries, actualAmountSpent", async () => {
  const fields = {
    title: "Annual Report",
    content: "Detailed summary",
    participants: 120,
    highlights: "Keynote speech",
    takeaways: "More hands-on labs",
    followUpPlan: "Q2 workshop",
    beneficiaries: 95,
    actualAmountSpent: 4500,
  };

  const { res: createRes, nextError } = await invoke("post", "/", author, {
    body: fields,
  });
  assert.equal(nextError, null);
  assert.equal(createRes.statusCode, 201);

  const created = createRes.body.data;
  assert.equal(created.participants, 120);
  assert.equal(created.highlights, "Keynote speech");
  assert.equal(created.takeaways, "More hands-on labs");
  assert.equal(created.followUpPlan, "Q2 workshop");
  assert.equal(created.beneficiaries, 95);
  assert.equal(created.actualAmountSpent, 4500);
  assert.equal(String(createdPayloads[0].createdBy), AUTHOR_ID);

  const { res: patchRes } = await invoke("patch", "/:id", author, {
    body: {
      participants: 150,
      highlights: "Updated highlights",
      takeaways: "Updated takeaways",
      followUpPlan: "Updated plan",
      beneficiaries: 130,
      actualAmountSpent: 5200,
    },
  });
  assert.equal(patchRes.statusCode, 200);
  assert.equal(currentReport.participants, 150);
  assert.equal(currentReport.highlights, "Updated highlights");
  assert.equal(currentReport.takeaways, "Updated takeaways");
  assert.equal(currentReport.followUpPlan, "Updated plan");
  assert.equal(currentReport.beneficiaries, 130);
  assert.equal(currentReport.actualAmountSpent, 5200);
});
