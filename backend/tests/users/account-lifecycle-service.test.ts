import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from "../../src/modules/users/models/user.model.js";

import RefreshToken from "../../src/modules/auth/models/refresh-token.model.js";
import RoleLimit from "../../src/modules/users/models/role-limit.model.js";

import ActivityLog, {
  ActivityAction,
} from "../../src/modules/audit/models/activity-log.model.js";

import {
  suspendAccount,
  disableAccount,
  restoreAccount,
} from "../../src/modules/users/services/account-lifecycle.service.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let superAdminId: mongoose.Types.ObjectId;

const createUser = async (
  overrides: Partial<{
    role: UserRole;
    accountStatus: AccountStatus;
    employmentStatus: EmploymentStatus;
  }> = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: "Test",
    lastName: "Account",
    email: `${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `TRAT-${uniqueId}`,
    role: overrides.role ?? UserRole.DEVELOPER,
    designation: "Test Employee",
    accountStatus: overrides.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus: overrides.employmentStatus ?? EmploymentStatus.ACTIVE,
  });
};

const createRefreshToken = async (userId: mongoose.Types.ObjectId) => {
  return RefreshToken.create({
    userId,
    tokenHash: `test-token-${new mongoose.Types.ObjectId()}`,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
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
    "MongoDB replica set rs0 is required for transaction tests.",
  );

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  const superAdmin = await createUser({
    role: UserRole.SUPER_ADMIN,
    accountStatus: AccountStatus.ACTIVE,
  });

  superAdminId = superAdmin._id;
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

test("SUPER_ADMIN suspends an active account, revokes refresh tokens and creates an audit log", async () => {
  const target = await createUser();
  const activeToken = await createRefreshToken(target._id);

  const result = await suspendAccount(
    target._id.toString(),
    superAdminId.toString(),
    UserRole.SUPER_ADMIN,
  );

  assert.equal(result.accountStatus, AccountStatus.SUSPENDED);
  assert.equal("passwordHash" in result, false);

  const revokedToken = await RefreshToken.findById(activeToken._id);

  assert.ok(revokedToken?.revokedAt);

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.ACCOUNT_SUSPENDED,
    resourceId: target._id,
  });

  assert.ok(auditLog);
  assert.equal(auditLog.actorId.toString(), superAdminId.toString());
  assert.equal(auditLog.resourceType, "USER");
  assert.equal(auditLog.metadata?.previousAccountStatus, AccountStatus.ACTIVE);
  assert.equal(auditLog.metadata?.newAccountStatus, AccountStatus.SUSPENDED);
});

test("SUPER_ADMIN disables an active account and revokes refresh tokens", async () => {
  const target = await createUser();
  const activeToken = await createRefreshToken(target._id);

  const result = await disableAccount(
    target._id.toString(),
    superAdminId.toString(),
    UserRole.SUPER_ADMIN,
  );

  assert.equal(result.accountStatus, AccountStatus.DISABLED);

  const revokedToken = await RefreshToken.findById(activeToken._id);

  assert.ok(revokedToken?.revokedAt);

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.ACCOUNT_DISABLED,
    resourceId: target._id,
  });

  assert.ok(auditLog);
});

test("restores a suspended account without issuing a refresh token", async () => {
  const target = await createUser({
    accountStatus: AccountStatus.SUSPENDED,
  });

  const result = await restoreAccount(
    target._id.toString(),
    superAdminId.toString(),
    UserRole.SUPER_ADMIN,
  );

  assert.equal(result.accountStatus, AccountStatus.ACTIVE);

  const tokenCount = await RefreshToken.countDocuments({
    userId: target._id,
  });

  assert.equal(tokenCount, 0);

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.ACCOUNT_RESTORED,
    resourceId: target._id,
  });

  assert.ok(auditLog);
  assert.equal(
    auditLog.metadata?.previousAccountStatus,
    AccountStatus.SUSPENDED,
  );
  assert.equal(auditLog.metadata?.newAccountStatus, AccountStatus.ACTIVE);
});

test("restores a disabled account", async () => {
  const target = await createUser({
    accountStatus: AccountStatus.DISABLED,
  });

  const result = await restoreAccount(
    target._id.toString(),
    superAdminId.toString(),
    UserRole.SUPER_ADMIN,
  );

  assert.equal(result.accountStatus, AccountStatus.ACTIVE);
});

test("does not revoke tokens when restoring an account", async () => {
  const target = await createUser({
    accountStatus: AccountStatus.SUSPENDED,
  });

  const token = await createRefreshToken(target._id);

  await restoreAccount(
    target._id.toString(),
    superAdminId.toString(),
    UserRole.SUPER_ADMIN,
  );

  const unchangedToken = await RefreshToken.findById(token._id);

  assert.equal(unchangedToken?.revokedAt, null);
});

test("rejects lifecycle management by a non-SUPER_ADMIN", async () => {
  const target = await createUser();

  await assert.rejects(
    suspendAccount(
      target._id.toString(),
      superAdminId.toString(),
      UserRole.ADMIN,
    ),
    /Only SUPER_ADMIN/,
  );

  const unchanged = await User.findById(target._id);

  assert.equal(unchanged?.accountStatus, AccountStatus.ACTIVE);
});

test("rejects self-management", async () => {
  await assert.rejects(
    suspendAccount(
      superAdminId.toString(),
      superAdminId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /cannot change the status of your own account/,
  );
});

test("rejects management of a SUPER_ADMIN account", async () => {
  const actor = await createUser();

  await assert.rejects(
    suspendAccount(
      superAdminId.toString(),
      actor._id.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /SUPER_ADMIN account cannot be managed/,
  );

  const unchanged = await User.findById(superAdminId);

  assert.equal(unchanged?.role, UserRole.SUPER_ADMIN);
  assert.equal(unchanged?.accountStatus, AccountStatus.ACTIVE);
});

test("rejects an invalid target user ID", async () => {
  await assert.rejects(
    suspendAccount("invalid-id", superAdminId.toString(), UserRole.SUPER_ADMIN),
    /Invalid user ID/,
  );
});

test("rejects an invalid acting user ID", async () => {
  const target = await createUser();

  await assert.rejects(
    suspendAccount(target._id.toString(), "invalid-id", UserRole.SUPER_ADMIN),
    /Invalid acting user ID/,
  );
});

test("rejects a nonexistent account", async () => {
  const nonexistentId = new mongoose.Types.ObjectId();

  await assert.rejects(
    suspendAccount(
      nonexistentId.toString(),
      superAdminId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /User account not found/,
  );
});

test("rejects suspension of a pending account", async () => {
  const target = await createUser({
    accountStatus: AccountStatus.PENDING,
  });

  await assert.rejects(
    suspendAccount(
      target._id.toString(),
      superAdminId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /Only active accounts can be suspended/,
  );
});

test("rejects disabling an already disabled account", async () => {
  const target = await createUser({
    accountStatus: AccountStatus.DISABLED,
  });

  await assert.rejects(
    disableAccount(
      target._id.toString(),
      superAdminId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /Only active accounts can be disabled/,
  );
});

test("rejects restoring an already active account", async () => {
  const target = await createUser({
    accountStatus: AccountStatus.ACTIVE,
  });

  await assert.rejects(
    restoreAccount(
      target._id.toString(),
      superAdminId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /Only suspended or disabled accounts can be restored/,
  );
});

test("suspension rolls back account status and token revocation when audit logging fails", async () => {
  const target = await createUser();
  const token = await createRefreshToken(target._id);
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error("Forced audit-log failure for account lifecycle test.");
    }) as typeof ActivityLog.create;

    await assert.rejects(
      suspendAccount(
        target._id.toString(),
        superAdminId.toString(),
        UserRole.SUPER_ADMIN,
      ),
      /Forced audit-log failure for account lifecycle test/,
    );
  } finally {
    ActivityLog.create = originalCreate;
  }

  const unchangedUser = await User.findById(target._id);
  const unchangedToken = await RefreshToken.findById(token._id);

  assert.equal(unchangedUser?.accountStatus, AccountStatus.ACTIVE);
  assert.equal(unchangedToken?.revokedAt, null);

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.ACCOUNT_SUSPENDED,
    resourceId: target._id,
  });

  assert.equal(auditLog, null);
});

test("ADMIN suspension, disabling and restoration never release or reserve another lifetime slot", async () => {
  const target = await createUser({
    role: UserRole.ADMIN,
  });

  await RoleLimit.create({
    role: UserRole.ADMIN,
    limit: 4,
    currentCount: 1,
  });

  const assertAdminCount = async () => {
    const adminLimit = await RoleLimit.findOne({
      role: UserRole.ADMIN,
    });

    assert.equal(
      adminLimit?.currentCount,
      1,
      "Account lifecycle changes must not alter the lifetime ADMIN account count.",
    );
  };

  await suspendAccount(
    target._id.toString(),
    superAdminId.toString(),
    UserRole.SUPER_ADMIN,
  );

  await assertAdminCount();

  await restoreAccount(
    target._id.toString(),
    superAdminId.toString(),
    UserRole.SUPER_ADMIN,
  );

  await assertAdminCount();

  await disableAccount(
    target._id.toString(),
    superAdminId.toString(),
    UserRole.SUPER_ADMIN,
  );

  await assertAdminCount();

  await restoreAccount(
    target._id.toString(),
    superAdminId.toString(),
    UserRole.SUPER_ADMIN,
  );

  await assertAdminCount();
});
