import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import User, {
  UserRole,
  AccountStatus,
  EmploymentStatus,
} from "../../src/modules/users/models/user.model.js";

import RoleLimit from "../../src/modules/users/models/role-limit.model.js";

import {
  initialiseRoleLimits,
  reserveRoleSlot,
} from "../../src/modules/users/services/role-limit.service.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

const createUser = async (role: UserRole) => {
  const id = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: "Test",
    lastName: "Role Limit",
    email: `role-limit-${id}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `ROLE-LIMIT-${id}`,
    role,
    designation: "Test Account",
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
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
    "Tests require the rs0 replica set.",
  );

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  await Promise.all([User.init(), RoleLimit.init()]);

  await createUser(UserRole.ADMIN);
  await createUser(UserRole.ADMIN);
  await createUser(UserRole.MINI_ADMIN);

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

test("initialises role limits using existing account counts", async () => {
  const adminLimit = await RoleLimit.findOne({
    role: "ADMIN",
  });

  const miniAdminLimit = await RoleLimit.findOne({
    role: "MINI_ADMIN",
  });

  assert.ok(adminLimit);
  assert.ok(miniAdminLimit);

  assert.equal(adminLimit.limit, 4);
  assert.equal(adminLimit.currentCount, 2);

  assert.equal(miniAdminLimit.limit, 3);
  assert.equal(miniAdminLimit.currentCount, 1);
});

test("preserves existing counters when role limits are reinitialised", async () => {
  await RoleLimit.updateOne({ role: "ADMIN" }, { $set: { currentCount: 3 } });

  await initialiseRoleLimits();

  const adminLimit = await RoleLimit.findOne({
    role: "ADMIN",
  });

  assert.equal(adminLimit?.limit, 4);
  assert.equal(adminLimit?.currentCount, 3);
});

test("reserves ADMIN slots atomically up to the configured limit", async () => {
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      await reserveRoleSlot("ADMIN", session);
    });

    const adminLimit = await RoleLimit.findOne({
      role: "ADMIN",
    });

    assert.equal(adminLimit?.currentCount, 4);

    await assert.rejects(
      session.withTransaction(async () => {
        await reserveRoleSlot("ADMIN", session);
      }),
      /maximum number of ADMIN accounts has been reached/,
    );

    const unchangedLimit = await RoleLimit.findOne({
      role: "ADMIN",
    });

    assert.equal(unchangedLimit?.currentCount, 4);
  } finally {
    await session.endSession();
  }
});

test("reserves MINI_ADMIN slots atomically up to the configured limit", async () => {
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      await reserveRoleSlot("MINI_ADMIN", session);
      await reserveRoleSlot("MINI_ADMIN", session);
    });

    const miniAdminLimit = await RoleLimit.findOne({
      role: "MINI_ADMIN",
    });

    assert.equal(miniAdminLimit?.currentCount, 3);

    await assert.rejects(
      session.withTransaction(async () => {
        await reserveRoleSlot("MINI_ADMIN", session);
      }),
      /maximum number of MINI_ADMIN accounts has been reached/,
    );

    const unchangedLimit = await RoleLimit.findOne({
      role: "MINI_ADMIN",
    });

    assert.equal(unchangedLimit?.currentCount, 3);
  } finally {
    await session.endSession();
  }
});

test("rolls back a reserved slot when its transaction fails", async () => {
  await RoleLimit.updateOne({ role: "ADMIN" }, { $set: { currentCount: 3 } });

  const session = await mongoose.startSession();

  try {
    await assert.rejects(
      session.withTransaction(async () => {
        await reserveRoleSlot("ADMIN", session);

        throw new Error("Forced transaction failure.");
      }),
      /Forced transaction failure/,
    );

    const adminLimit = await RoleLimit.findOne({
      role: "ADMIN",
    });

    assert.equal(adminLimit?.currentCount, 3);
  } finally {
    await session.endSession();
  }
});
