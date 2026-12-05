import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import User, {
  AccountStatus,
  EmploymentStatus,
  ManagerScope,
  UserRole,
} from "../../src/modules/users/models/user.model.js";

import Project, {
  ProjectPriority,
  ProjectStatus,
} from "../../src/modules/projects/models/project.model.js";

import ProjectPermissionModel, {
  ProjectPermission,
} from "../../src/modules/projects/models/project-permission.model.js";

import { authorizeProjectReport } from "../../src/modules/reports/services/report-access.service.js";

import {
  ReportAuthorizationError,
  type ReportActor,
} from "../../src/modules/reports/policies/report-access.policy.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let departmentA: mongoose.Types.ObjectId;
let departmentB: mongoose.Types.ObjectId;
let projectA: mongoose.Types.ObjectId;
let projectB: mongoose.Types.ObjectId;
let superAdminId: mongoose.Types.ObjectId;

const createUser = async (
  role: UserRole,
  suffix: string,
  options: {
    departmentId?: mongoose.Types.ObjectId | null;
    managerScope?: ManagerScope;
    accountStatus?: AccountStatus;
    employmentStatus?: EmploymentStatus;
  } = {},
) => {
  return User.create({
    firstName: "Report",
    lastName: "Test",
    email: `report-access-${suffix}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `REPORT-${suffix}`,
    role,
    designation: "Test Position",
    departmentId: options.departmentId ?? null,
    managerScope: options.managerScope,
    accountStatus: options.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus: options.employmentStatus ?? EmploymentStatus.ACTIVE,
  });
};

const createProject = async (
  code: string,
  departmentId: mongoose.Types.ObjectId,
  ownerId: mongoose.Types.ObjectId,
  projectMembers: mongoose.Types.ObjectId[] = [],
) => {
  const project = await Project.create({
    name: `Report Access ${code}`,
    code,
    description: "Report access integration test.",
    departmentId,
    ownerId,
    createdBy: ownerId,
    startDate: new Date("2026-01-01"),
    targetEndDate: new Date("2027-01-01"),
    status: ProjectStatus.ACTIVE,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: projectMembers.map((userId) => ({
      userId,
      addedBy: ownerId,
      addedAt: new Date(),
    })),
  });

  return project._id;
};

const createActor = (user: {
  _id: mongoose.Types.ObjectId;
  role: UserRole;
  departmentId?: mongoose.Types.ObjectId | null;
  managerScope?: ManagerScope;
}): ReportActor => ({
  id: user._id.toString(),
  role: user.role,
  departmentId: user.departmentId?.toString() ?? null,
  managerScope: user.managerScope,
});

const grantViewPermission = async (
  projectId: mongoose.Types.ObjectId,
  userId: mongoose.Types.ObjectId,
  grantedBy: mongoose.Types.ObjectId,
) => {
  await ProjectPermissionModel.create({
    projectId,
    userId,
    permission: ProjectPermission.VIEW_PROJECT,
    grantedBy,
    grantedAt: new Date(),
    revokedAt: null,
  });
};

before(async () => {
  assert.ok(mongoUri, "TRAT_TEST_MONGODB_URI must be configured.");

  const parsedUri = new URL(mongoUri);

  assert.equal(
    parsedUri.pathname.slice(1),
    TEST_DATABASE,
    "Tests must only use the dedicated test database.",
  );

  assert.equal(
    parsedUri.searchParams.get("replicaSet"),
    "rs0",
    "MongoDB replica set rs0 is required.",
  );

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  departmentA = new mongoose.Types.ObjectId();
  departmentB = new mongoose.Types.ObjectId();

  const superAdmin = await createUser(UserRole.SUPER_ADMIN, "super-admin");

  superAdminId = superAdmin._id;

  const developer = await createUser(UserRole.DEVELOPER, "developer");

  projectA = await createProject(
    "REPORT-PROJECT-A",
    departmentA,
    superAdminId,
    [developer._id],
  );

  projectB = await createProject("REPORT-PROJECT-B", departmentB, superAdminId);
});

after(async () => {
  try {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
  } finally {
    await mongoose.disconnect();
  }
});

test("SUPER_ADMIN can access project reports", async () => {
  const user = await User.findById(superAdminId);

  assert.ok(user);

  await assert.doesNotReject(
    authorizeProjectReport(createActor(user), projectB.toString()),
  );
});

test("ADMIN can access project reports across departments", async () => {
  const admin = await createUser(UserRole.ADMIN, "admin");

  await assert.doesNotReject(
    authorizeProjectReport(createActor(admin), projectB.toString()),
  );
});

test("CENTRAL RESOURCE_MANAGER can access projects across departments", async () => {
  const manager = await createUser(
    UserRole.RESOURCE_MANAGER,
    "central-manager",
    { managerScope: ManagerScope.CENTRAL },
  );

  await assert.doesNotReject(
    authorizeProjectReport(createActor(manager), projectB.toString()),
  );
});

test("DEPARTMENTAL RESOURCE_MANAGER can access reports for own department", async () => {
  const manager = await createUser(
    UserRole.RESOURCE_MANAGER,
    "department-manager",
    {
      departmentId: departmentA,
      managerScope: ManagerScope.DEPARTMENTAL,
    },
  );

  await assert.doesNotReject(
    authorizeProjectReport(createActor(manager), projectA.toString()),
  );
});

test("DEPARTMENTAL RESOURCE_MANAGER cannot access another department project report", async () => {
  const manager = await createUser(
    UserRole.RESOURCE_MANAGER,
    "restricted-manager",
    {
      departmentId: departmentA,
      managerScope: ManagerScope.DEPARTMENTAL,
    },
  );

  await assert.rejects(
    authorizeProjectReport(createActor(manager), projectB.toString()),
    ReportAuthorizationError,
  );
});

test("DEVELOPER can access reports for a project they belong to", async () => {
  const developer = await User.findOne({
    email: "report-access-developer@example.test",
  });

  assert.ok(developer);

  await assert.doesNotReject(
    authorizeProjectReport(createActor(developer), projectA.toString()),
  );
});

test("DEVELOPER cannot access reports for a project they do not belong to", async () => {
  const developer = await User.findOne({
    email: "report-access-developer@example.test",
  });

  assert.ok(developer);

  await assert.rejects(
    authorizeProjectReport(createActor(developer), projectB.toString()),
    ReportAuthorizationError,
  );
});

test("MINI_ADMIN with active VIEW_PROJECT permission can access project reports", async () => {
  const miniAdmin = await createUser(UserRole.MINI_ADMIN, "mini-admin");

  await grantViewPermission(projectA, miniAdmin._id, superAdminId);

  await assert.doesNotReject(
    authorizeProjectReport(createActor(miniAdmin), projectA.toString()),
  );
});

test("STAKEHOLDER with active VIEW_PROJECT permission can access project reports", async () => {
  const stakeholder = await createUser(UserRole.STAKEHOLDER, "stakeholder");

  await grantViewPermission(projectA, stakeholder._id, superAdminId);

  await assert.doesNotReject(
    authorizeProjectReport(createActor(stakeholder), projectA.toString()),
  );
});

test("MINI_ADMIN without VIEW_PROJECT permission cannot access project reports", async () => {
  const miniAdmin = await createUser(
    UserRole.MINI_ADMIN,
    "mini-admin-no-permission",
  );

  await assert.rejects(
    authorizeProjectReport(createActor(miniAdmin), projectA.toString()),
    ReportAuthorizationError,
  );
});

test("revoked VIEW_PROJECT permission does not grant report access", async () => {
  const stakeholder = await createUser(
    UserRole.STAKEHOLDER,
    "revoked-stakeholder",
  );

  await ProjectPermissionModel.create({
    projectId: projectA,
    userId: stakeholder._id,
    permission: ProjectPermission.VIEW_PROJECT,
    grantedBy: superAdminId,
    grantedAt: new Date(),
    revokedAt: new Date(),
    revokedBy: superAdminId,
    revocationReason: "Access revoked for testing.",
  });

  await assert.rejects(
    authorizeProjectReport(createActor(stakeholder), projectA.toString()),
    ReportAuthorizationError,
  );
});

test("inactive user account cannot access project reports", async () => {
  const user = await createUser(UserRole.ADMIN, "suspended-admin", {
    accountStatus: AccountStatus.SUSPENDED,
  });

  await assert.rejects(
    authorizeProjectReport(createActor(user), projectA.toString()),
    /account or employment is not active/,
  );
});

test("terminated employee cannot access project reports", async () => {
  const user = await createUser(UserRole.ADMIN, "terminated-admin", {
    employmentStatus: EmploymentStatus.TERMINATED,
  });

  await assert.rejects(
    authorizeProjectReport(createActor(user), projectA.toString()),
    /account or employment is not active/,
  );
});

test("invalid project ID is rejected", async () => {
  const user = await User.findById(superAdminId);

  assert.ok(user);

  await assert.rejects(
    authorizeProjectReport(createActor(user), "invalid-project-id"),
    /Invalid project ID/,
  );
});

test("missing project is rejected", async () => {
  const user = await User.findById(superAdminId);

  assert.ok(user);

  await assert.rejects(
    authorizeProjectReport(
      createActor(user),
      new mongoose.Types.ObjectId().toString(),
    ),
    /Project not found/,
  );
});
