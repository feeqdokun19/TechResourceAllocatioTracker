import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from "../../src/modules/users/models/user.model.js";

import ActivityLog, {
  ActivityAction,
} from "../../src/modules/audit/models/activity-log.model.js";

import { createAdministrativeUser } from "../../src/modules/users/services/administrative-user.service.js";
import RoleLimit from "../../src/modules/users/models/role-limit.model.js";
import { initialiseRoleLimits } from "../../src/modules/users/services/role-limit.service.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let creatorId: mongoose.Types.ObjectId;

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

  const creator = await User.create({
    firstName: "Audit",
    lastName: "Creator",
    email: "admin-audit-creator@example.test",
    passwordHash: "test-password-hash",
    employeeId: "ADMIN-AUDIT-CREATOR",
    role: UserRole.SUPER_ADMIN,
    designation: "System Administrator",
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  creatorId = creator._id;

  await initialiseRoleLimits();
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

const administrativeUserInput = (suffix: string) => ({
  firstName: "Audit",
  lastName: "Developer",
  email: `audit-developer-${suffix}@example.test`,
  password: "A-strong-test-password-123",
  employeeId: `AUDIT-DEV-${suffix}`,
  departmentId: null,
  designation: "Software Developer",
  weeklyCapacityHours: 40,
  role: UserRole.DEVELOPER,
});

test("administrative account creation persists an ADMIN_ACCOUNT_CREATED audit event", async () => {
  const createdUser = await createAdministrativeUser(
    administrativeUserInput("SUCCESS"),
    UserRole.SUPER_ADMIN,
    creatorId.toString(),
  );

  assert.equal(createdUser.email, "audit-developer-success@example.test");
  assert.equal("passwordHash" in createdUser, false);

  const log = await ActivityLog.findOne({
    action: ActivityAction.ADMIN_ACCOUNT_CREATED,
    resourceId: createdUser._id,
  });

  assert.ok(log);
  assert.equal(log.actorId.toString(), creatorId.toString());
  assert.equal(log.targetUserId?.toString(), createdUser._id.toString());
  assert.equal(log.resourceType, "USER");
  assert.equal(log.resourceId.toString(), createdUser._id.toString());
  assert.equal(log.description, "Created a DEVELOPER account.");
  assert.equal(log.metadata["role"], UserRole.DEVELOPER);
  assert.equal(log.metadata["departmentId"], null);
});

test("administrative account creation rolls back when audit-log creation fails", async () => {
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error("Forced administrative account audit failure.");
    }) as typeof ActivityLog.create;

    await assert.rejects(
      createAdministrativeUser(
        administrativeUserInput("ROLLBACK"),
        UserRole.SUPER_ADMIN,
        creatorId.toString(),
      ),
      /Forced administrative account audit failure/,
    );

    const user = await User.findOne({
      email: "audit-developer-ROLLBACK@example.test",
    });

    assert.equal(
      user,
      null,
      "User account must not persist when its audit event fails.",
    );

    const rollbackLogs = await ActivityLog.find({
      action: ActivityAction.ADMIN_ACCOUNT_CREATED,
      description: "Created a DEVELOPER account.",
    });

    assert.equal(
      rollbackLogs.length,
      1,
      "Only the successful account creation audit event should remain.",
    );
  } finally {
    ActivityLog.create = originalCreate;
  }
});

test("ADMIN account creation reserves an ADMIN role slot", async () => {
  const createdUser = await createAdministrativeUser(
    {
      ...administrativeUserInput("ADMIN-SLOT"),
      role: UserRole.ADMIN,
    },
    UserRole.SUPER_ADMIN,
    creatorId.toString(),
  );

  assert.equal(createdUser.role, UserRole.ADMIN);
  assert.equal(createdUser.accountStatus, AccountStatus.PENDING);

  const adminLimit = await RoleLimit.findOne({
    role: UserRole.ADMIN,
  });

  assert.equal(adminLimit?.currentCount, 1);
});

test("failed MINI_ADMIN account creation rolls back its reserved role slot", async () => {
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error("Forced MINI_ADMIN audit failure.");
    }) as typeof ActivityLog.create;

    await assert.rejects(
      createAdministrativeUser(
        {
          ...administrativeUserInput("MINI-ADMIN-ROLLBACK"),
          role: UserRole.MINI_ADMIN,
        },
        UserRole.SUPER_ADMIN,
        creatorId.toString(),
      ),
      /Forced MINI_ADMIN audit failure/,
    );

    const user = await User.findOne({
      email: "audit-developer-MINI-ADMIN-ROLLBACK@example.test",
    });

    assert.equal(user, null);

    const miniAdminLimit = await RoleLimit.findOne({
      role: UserRole.MINI_ADMIN,
    });

    assert.equal(
      miniAdminLimit?.currentCount,
      0,
      "The MINI_ADMIN slot must be released when account creation rolls back.",
    );
  } finally {
    ActivityLog.create = originalCreate;
  }
});
