/**
 * Default RBAC reference data: system roles, modules, actions and the
 * role-permission matrix. Shared by the dev seed (destructive) and the
 * production bootstrap (additive, idempotent).
 */

// ==========================================
// RBAC Data Definitions
// ==========================================
const systemRoles = [
  {
    name: "local_advisory_committee",
    displayName: "Local Advisory Committee",
    level: "super_admin",
    scope: "global",
    description: "Deans, directors and the fathers: full access",
  },
  {
    name: "society_joint_secretary",
    displayName: "Society Joint Secretary",
    level: "office_bearer",
    scope: "society",
    description: "Assists the society secretary",
  },
  {
    name: "society_junior_webmaster",
    displayName: "Society Junior Webmaster",
    level: "office_bearer",
    scope: "society",
    description: "Assists the society webmaster",
  },
  {
    name: "sb_joint_secretary",
    displayName: "SB Joint Secretary",
    level: "office_bearer",
    scope: "student_branch",
    description: "Assists the SB secretary",
  },
  {
    name: "sb_junior_webmaster",
    displayName: "SB Junior Webmaster",
    level: "office_bearer",
    scope: "student_branch",
    description: "Assists the SB webmaster",
  },
  {
    name: "sb_branch_counselor",
    displayName: "SB Branch Counselor",
    level: "super_admin",
    scope: "global",
    description:
      "All access across every society and the entire student branch - full data, full settings",
  },
  {
    name: "society_faculty_advisor",
    displayName: "Society Faculty Advisor",
    level: "faculty_advisor",
    scope: "society",
    description: "Full access scoped to their assigned society",
  },
  {
    name: "society_chair",
    displayName: "Society Chair",
    level: "office_bearer",
    scope: "society",
    description:
      "Admin of their society: manage members/OBs, reports, finance and settings",
  },
  {
    name: "society_chair_elect",
    displayName: "Society Chair Elect",
    level: "office_bearer",
    scope: "society",
    description: "Society chair elect with access per role and clearance level",
  },
  {
    name: "society_secretary",
    displayName: "Society Secretary",
    level: "office_bearer",
    scope: "society",
    description: "Society secretary with access per role and clearance level",
  },
  {
    name: "society_treasurer",
    displayName: "Society Treasurer",
    level: "office_bearer",
    scope: "society",
    description: "Society treasurer with finance-heavy administrative access",
  },
  {
    name: "society_webmaster",
    displayName: "Society Webmaster",
    level: "office_bearer",
    scope: "society",
    description:
      "Society webmaster with community and tech-heavy administrative access",
  },
  {
    name: "society_member",
    displayName: "Society Member",
    level: "member",
    scope: "society",
    description:
      "Society member with view and participate access within their society",
  },
  {
    name: "sb_chair",
    displayName: "SB Chair",
    level: "office_bearer",
    scope: "student_branch",
    description:
      "Branch-wide chair with administrative access across the entire student branch",
  },
  {
    name: "sb_chair_elect",
    displayName: "SB Chair Elect",
    level: "office_bearer",
    scope: "student_branch",
    description:
      "Branch-wide chair elect with administrative access across the student branch",
  },
  {
    name: "sb_secretary",
    displayName: "SB Secretary",
    level: "office_bearer",
    scope: "student_branch",
    description:
      "Branch-wide secretary with administrative access across the student branch",
  },
  {
    name: "sb_treasurer",
    displayName: "SB Treasurer",
    level: "office_bearer",
    scope: "student_branch",
    description:
      "Branch-wide treasurer with finance-heavy administrative access",
  },
  {
    name: "sb_webmaster",
    displayName: "SB Webmaster",
    level: "office_bearer",
    scope: "student_branch",
    description:
      "Branch-wide webmaster with community and tech-heavy administrative access",
  },
  {
    name: "ieee_member",
    displayName: "IEEE Member",
    level: "member",
    scope: "society",
    description:
      "General IEEE Member with access limited to their own society (per the community_hub: limited_own_scope RBAC matrix entry)",
  },
];

const rbacModules = [
  "finance",
  "events",
  "projects",
  "reports",
  "community_hub",
  "members",
  "announcements",
  "dashboard",
  "settings",
  "roles_access",
];

const rbacActions = [
  "view",
  "create",
  "edit",
  "delete",
  "approve",
  "export",
  "manage_settings",
];

const defaultMatrixMapping = {
  // Positions (chair, secretary, treasurer, ...) are generated below from `positions`.
  sb_branch_counselor: { "*": "full" },
  society_member: {
    "events:view": "limited_own_scope",
    "projects:view": "limited_own_scope",
    "community_hub:view": "limited_own_scope",
    "community_hub:create": "limited_own_scope",
    "announcements:view": "limited_own_scope",
    "dashboard:view": "limited_own_scope",
  },
  ieee_member: {
    "events:view": "limited_own_scope",
    "projects:view": "limited_own_scope",
    "community_hub:view": "limited_own_scope",
    "community_hub:create": "limited_own_scope",
    "announcements:view": "limited_own_scope",
    "dashboard:view": "limited_own_scope",
  },
};

// Default access per position; the super admin can edit it in the app. The same
// positions apply to a society and to the Student Branch.
const own = (keys) =>
  Object.fromEntries(keys.map((key) => [key, "limited_own_scope"]));
const grant = (module, actions) =>
  actions.map((action) => `${module}:${action}`);
const ALL_MODULES = [
  "finance",
  "events",
  "projects",
  "reports",
  "community_hub",
  "members",
  "announcements",
  "dashboard",
  "settings",
];
const EDIT = ["view", "create", "edit"];
const everything = own([
  ...ALL_MODULES.map((m) => `${m}:*`),
  "roles_access:view",
]);

const secretary = [
  ...["events", "projects", "announcements", "community_hub"].map(
    (m) => `${m}:*`,
  ),
  ...grant("reports", EDIT),
  "members:view",
  "dashboard:view",
];
const webmaster = [
  "announcements:*",
  "community_hub:*",
  ...grant("events", EDIT),
  "projects:view",
  "members:view",
  "dashboard:view",
];
// Junior positions do the same work without deleting or approving.
const junior = (keys) =>
  keys.flatMap((key) =>
    key.endsWith(":*") ? grant(key.slice(0, -2), EDIT) : [key],
  );

const positions = {
  // Reports and NFAs are approved by the faculty advisor only.
  chair: { ...everything, "reports:approve": "none" },
  chair_elect: {
    ...own([
      ...["events", "projects", "announcements", "community_hub"].map(
        (m) => `${m}:*`,
      ),
      ...grant("reports", EDIT),
      "finance:view",
      "members:view",
      "dashboard:view",
    ]),
  },
  secretary: own(secretary),
  joint_secretary: own(junior(secretary)),
  treasurer: own([
    ...grant("finance", [
      "view",
      "create",
      "edit",
      "delete",
      "approve",
      "export",
    ]),
    "events:view",
    "projects:view",
    "reports:view",
    "members:view",
    "announcements:view",
    "community_hub:view",
    "community_hub:create",
    "dashboard:view",
  ]),
  webmaster: own(webmaster),
  junior_webmaster: own(junior(webmaster)),
};
for (const prefix of ["society", "sb"]) {
  for (const [position, access] of Object.entries(positions)) {
    defaultMatrixMapping[`${prefix}_${position}`] = access;
  }
}
defaultMatrixMapping.society_faculty_advisor = everything;
defaultMatrixMapping.local_advisory_committee = { "*": "full" };

/**
 * Create any missing roles, permissions and role-permission rows. Existing rows are
 * left untouched (the matrix is editable in the app, so a re-run must not reset it).
 * Must run inside a transaction client `tx`. Returns the role rows by name.
 */
async function ensureRbacDefaults(tx) {
  const dbRoles = {};
  for (const r of systemRoles) {
    dbRoles[r.name] = await tx.role.upsert({
      where: { name: r.name },
      update: {},
      create: { ...r, isSystemRole: true },
    });
  }

  const dbPermissions = {};
  for (const mod of rbacModules) {
    for (const act of rbacActions) {
      const key = `${mod}:${act}`;
      dbPermissions[key] = await tx.permission.upsert({
        where: { key },
        update: {},
        create: {
          module: mod,
          action: act,
          key,
          description: `Allows ${act} actions in ${mod} module`,
        },
      });
    }
  }

  const matrixRows = buildMatrixRows(dbRoles, dbPermissions);
  const created = await tx.rolePermission.createMany({
    data: matrixRows,
    skipDuplicates: true,
  });
  return {
    roles: dbRoles,
    permissions: dbPermissions,
    matrixSize: matrixRows.length,
    matrixCreated: created.count,
  };
}

/** Expand defaultMatrixMapping patterns into unique role/permission rows. */
function buildMatrixRows(dbRoles, dbPermissions) {
  const matrixRows = new Map(); // "roleId:permId" -> row (later entries override earlier)
  for (const [roleName, mapping] of Object.entries(defaultMatrixMapping)) {
    const roleDoc = dbRoles[roleName];
    if (!roleDoc) continue;
    for (const [permPattern, level] of Object.entries(mapping)) {
      let matchingKeys = [];
      if (permPattern === "*") {
        matchingKeys = Object.keys(dbPermissions);
      } else if (permPattern.endsWith(":*")) {
        const modPrefix = permPattern.split(":")[0];
        matchingKeys = Object.keys(dbPermissions).filter((k) =>
          k.startsWith(`${modPrefix}:`),
        );
      } else {
        matchingKeys = [permPattern];
      }
      for (const key of matchingKeys) {
        const permDoc = dbPermissions[key];
        if (!permDoc) continue;
        matrixRows.set(`${roleDoc.id}:${permDoc.id}`, {
          roleId: roleDoc.id,
          permissionId: permDoc.id,
          accessLevel: level,
        });
      }
    }
  }
  return [...matrixRows.values()];
}

module.exports = {
  systemRoles,
  rbacModules,
  rbacActions,
  defaultMatrixMapping,
  buildMatrixRows,
  ensureRbacDefaults,
};
