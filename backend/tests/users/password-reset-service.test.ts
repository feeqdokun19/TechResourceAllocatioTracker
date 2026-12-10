import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import RefreshToken from '../../src/modules/auth/models/refresh-token.model.js';

import ActivityLog, {
  ActivityAction,
} from '../../src/modules/audit/models/activity-log.model.js';

import { resetUserPassword } from '../../src/modules/users/services/password-reset.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const TEST_URI = process.env.TRAT_TEST_MONGODB_URI;

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

const createUser = async (
  overrides: Partial<{
    role: UserRole;
    accountStatus: AccountStatus;
    employmentStatus: EmploymentStatus;
    tokenVersion: number;
    mustChangePassword: boolean;
  }> = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Reset',
    lastName: 'Test',
    email: `${uniqueId}@example.test`,
    passwordHash: await bcrypt.hash('Original-Password-123!', 4),
    employeeId: `TRAT-${uniqueId}`,
    role: overrides.role ?? UserRole.DEVELOPER,
    designation: 'Test Employee',
    accountStatus: overrides.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus:
      overrides.employmentStatus ?? EmploymentStatus.ACTIVE,
    tokenVersion: overrides.tokenVersion ?? 0,
    mustChangePassword: overrides.mustChangePassword ?? false,
  });
};

const createStoredRefreshToken = async (
  userId: mongoose.Types.ObjectId,
  suffix: string,
) => {
  const token = `test-refresh-token-${suffix}`;

  await RefreshToken.create({
    userId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

  return token;
};

before(async () => {
  assert.ok(TEST_URI, 'TRAT_TEST_MONGODB_URI must be configured');

  const parsedUri = new URL(TEST_URI);

  assert.equal(parsedUri.pathname.slice(1), TEST_DATABASE);
  assert.equal(parsedUri.searchParams.get('replicaSet'), 'rs0');

  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();

  await User.init();
  await RefreshToken.init();
  await ActivityLog.init();
});

beforeEach(async () => {
  await User.deleteMany({});
  await RefreshToken.deleteMany({});
  await ActivityLog.deleteMany({});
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

test('SUPER_ADMIN resets another user password and revokes all active sessions', async () => {
  const administrator = await createUser({
    role: UserRole.SUPER_ADMIN,
    tokenVersion: 2,
  });

  const target = await createUser({
    role: UserRole.DEVELOPER,
    tokenVersion: 4,
  });

  await createStoredRefreshToken(target._id, 'one');
  await createStoredRefreshToken(target._id, 'two');

  const result = await resetUserPassword({
    targetUserId: target._id.toString(),
    actorUserId: administrator._id.toString(),
    ipAddress: '127.0.0.1',
    userAgent: 'Password-reset-test',
  });

  assert.equal(result.user.userId, target._id.toString());
  assert.equal(result.user.email, target.email);
  assert.equal(result.user.role, UserRole.DEVELOPER);
  assert.equal(typeof result.temporaryPassword, 'string');
  assert.ok(result.temporaryPassword.length >= 32);

  const updatedTarget = await User.findById(target._id).select('+passwordHash');

  assert.ok(updatedTarget);
  assert.equal(updatedTarget.tokenVersion, 5);
  assert.equal(updatedTarget.mustChangePassword, true);
  assert.ok(updatedTarget.passwordChangedAt);

  assert.equal(
    await bcrypt.compare(result.temporaryPassword, updatedTarget.passwordHash),
    true,
  );

  assert.equal(
    await bcrypt.compare('Original-Password-123!', updatedTarget.passwordHash),
    false,
  );

  assert.equal(
    await RefreshToken.countDocuments({
      userId: target._id,
      revokedAt: null,
    }),
    0,
  );

  assert.equal(
    await RefreshToken.countDocuments({
      userId: target._id,
      revokedAt: { $ne: null },
    }),
    2,
  );

  const auditLog = await ActivityLog.findOne({
    actorId: administrator._id,
    action: ActivityAction.PASSWORD_RESET,
    resourceId: target._id,
  });

  assert.ok(auditLog);
  assert.equal(auditLog.resourceType, 'USER');
  assert.equal(auditLog.targetUserId?.toString(), target._id.toString());
  assert.equal(auditLog.ipAddress, '127.0.0.1');
  assert.equal(auditLog.userAgent, 'Password-reset-test');
  assert.equal(auditLog.metadata?.forcedPasswordChange, true);
  assert.equal(
    JSON.stringify(auditLog.toObject()).includes(result.temporaryPassword),
    false,
  );
});

test('ADMIN can reset a non-SUPER_ADMIN account', async () => {
  const administrator = await createUser({
    role: UserRole.ADMIN,
  });

  const target = await createUser({
    role: UserRole.RESOURCE_MANAGER,
  });

  const result = await resetUserPassword({
    targetUserId: target._id.toString(),
    actorUserId: administrator._id.toString(),
  });

  assert.equal(result.user.userId, target._id.toString());

  const updatedTarget = await User.findById(target._id);

  assert.equal(updatedTarget?.mustChangePassword, true);
  assert.equal(updatedTarget?.tokenVersion, 1);
});

test('ADMIN cannot reset a SUPER_ADMIN password', async () => {
  const administrator = await createUser({
    role: UserRole.ADMIN,
  });

  const superAdmin = await createUser({
    role: UserRole.SUPER_ADMIN,
  });

  await assert.rejects(
    resetUserPassword({
      targetUserId: superAdmin._id.toString(),
      actorUserId: administrator._id.toString(),
    }),
    /ADMIN cannot reset a SUPER_ADMIN password/,
  );

  const unchanged = await User.findById(superAdmin._id).select('+passwordHash');

  assert.ok(unchanged);
  assert.equal(unchanged.tokenVersion, 0);
  assert.equal(unchanged.mustChangePassword, false);
  assert.equal(
    await bcrypt.compare('Original-Password-123!', unchanged.passwordHash),
    true,
  );

  assert.equal(await ActivityLog.countDocuments({}), 0);
});

test('rejects an administrator attempting to reset their own password', async () => {
  const administrator = await createUser({
    role: UserRole.ADMIN,
  });

  await assert.rejects(
    resetUserPassword({
      targetUserId: administrator._id.toString(),
      actorUserId: administrator._id.toString(),
    }),
    /cannot reset your own password/,
  );

  const unchanged = await User.findById(administrator._id);

  assert.equal(unchanged?.tokenVersion, 0);
  assert.equal(unchanged?.mustChangePassword, false);
});

test('rejects self-reset when ObjectId strings differ only in letter casing', async () => {
  const administrator = await createUser({
    role: UserRole.ADMIN,
  });

  await assert.rejects(
    resetUserPassword({
      targetUserId: administrator._id.toString().toUpperCase(),
      actorUserId: administrator._id.toString().toLowerCase(),
    }),
    /cannot reset your own password/,
  );
});

test('rejects a non-administrator even when calling the service directly', async () => {
  const developer = await createUser({
    role: UserRole.DEVELOPER,
  });

  const target = await createUser();

  await assert.rejects(
    resetUserPassword({
      targetUserId: target._id.toString(),
      actorUserId: developer._id.toString(),
    }),
    /permission to reset passwords/,
  );

  assert.equal(
    (await User.findById(target._id))?.tokenVersion,
    0,
  );
});

test('rejects an administrator with a suspended account', async () => {
  const administrator = await createUser({
    role: UserRole.ADMIN,
    accountStatus: AccountStatus.SUSPENDED,
  });

  const target = await createUser();

  await assert.rejects(
    resetUserPassword({
      targetUserId: target._id.toString(),
      actorUserId: administrator._id.toString(),
    }),
    /administrator account is not active/,
  );
});

test('rejects an administrator with inactive employment', async () => {
  const administrator = await createUser({
    role: UserRole.ADMIN,
    employmentStatus: EmploymentStatus.INACTIVE,
  });

  const target = await createUser();

  await assert.rejects(
    resetUserPassword({
      targetUserId: target._id.toString(),
      actorUserId: administrator._id.toString(),
    }),
    /administrator account is not active/,
  );
});

test('rejects an invalid target user ID', async () => {
  const administrator = await createUser({
    role: UserRole.SUPER_ADMIN,
  });

  await assert.rejects(
    resetUserPassword({
      targetUserId: 'invalid-id',
      actorUserId: administrator._id.toString(),
    }),
    /Invalid target user ID/,
  );
});

test('rejects an invalid acting administrator ID', async () => {
  const target = await createUser();

  await assert.rejects(
    resetUserPassword({
      targetUserId: target._id.toString(),
      actorUserId: 'invalid-id',
    }),
    /Invalid acting user ID/,
  );
});

test('rejects a target account that does not exist', async () => {
  const administrator = await createUser({
    role: UserRole.SUPER_ADMIN,
  });

  const missingUserId = new mongoose.Types.ObjectId().toString();

  await assert.rejects(
    resetUserPassword({
      targetUserId: missingUserId,
      actorUserId: administrator._id.toString(),
    }),
    /Target user account not found/,
  );
});

test('rejects an administrator account that does not exist', async () => {
  const target = await createUser();

  const missingAdministratorId = new mongoose.Types.ObjectId().toString();

  await assert.rejects(
    resetUserPassword({
      targetUserId: target._id.toString(),
      actorUserId: missingAdministratorId,
    }),
    /Administrator account not found/,
  );

  assert.equal(
    (await User.findById(target._id))?.tokenVersion,
    0,
  );
});
