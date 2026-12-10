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

import { changeUserPassword } from '../../src/modules/auth/services/password-change.service.js';
import { AuthError } from '../../src/modules/auth/errors/auth.error.js';

import {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const TEST_URI = process.env.TRAT_TEST_MONGODB_URI;
const CURRENT_PASSWORD = 'Current-Test-Password-123!';
const NEW_PASSWORD = 'New-Test-Password-456!';

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

const createUser = async (
  overrides: Partial<{
    tokenVersion: number;
    mustChangePassword: boolean;
  }> = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Password',
    lastName: 'Test',
    email: `${uniqueId}@example.test`,
    passwordHash: await bcrypt.hash(CURRENT_PASSWORD, 4),
    employeeId: `TRAT-${uniqueId}`,
    role: UserRole.DEVELOPER,
    designation: 'Test Developer',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    tokenVersion: overrides.tokenVersion ?? 0,
    mustChangePassword: overrides.mustChangePassword ?? false,
  });
};

const createStoredRefreshToken = async (
  userId: mongoose.Types.ObjectId,
  tokenVersion = 0,
) => {
  const token = generateRefreshToken(userId.toString(), tokenVersion);
  const payload = verifyRefreshToken(token);

  assert.ok(payload.exp);

  await RefreshToken.create({
    userId,
    tokenHash: hashToken(token),
    expiresAt: new Date(payload.exp * 1000),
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

test('changes password, clears forced-change flag and revokes all sessions', async () => {
  const user = await createUser({
    tokenVersion: 2,
    mustChangePassword: true,
  });

  const oldAccessToken = generateAccessToken(user._id.toString(), 2);

  await createStoredRefreshToken(user._id, 2);
  await createStoredRefreshToken(user._id, 2);

  await changeUserPassword({
    userId: user._id.toString(),
    input: {
      currentPassword: CURRENT_PASSWORD,
      newPassword: NEW_PASSWORD,
    },
    ipAddress: '127.0.0.1',
    userAgent: 'Password-change-test',
  });

  const updatedUser = await User.findById(user._id).select('+passwordHash');

  assert.ok(updatedUser);
  assert.equal(updatedUser.tokenVersion, 3);
  assert.equal(updatedUser.mustChangePassword, false);
  assert.ok(updatedUser.passwordChangedAt);

  assert.equal(
    await bcrypt.compare(NEW_PASSWORD, updatedUser.passwordHash),
    true,
  );

  assert.equal(
    await bcrypt.compare(CURRENT_PASSWORD, updatedUser.passwordHash),
    false,
  );

  assert.equal(
    verifyAccessToken(oldAccessToken).tokenVersion,
    2,
  );

  assert.equal(
    await RefreshToken.countDocuments({
      userId: user._id,
      revokedAt: null,
    }),
    0,
  );

  const auditLog = await ActivityLog.findOne({
    actorId: user._id,
    action: ActivityAction.PASSWORD_CHANGED,
  });

  assert.ok(auditLog);
  assert.equal(auditLog.resourceType, 'USER');
  assert.equal(auditLog.resourceId.toString(), user._id.toString());
  assert.equal(auditLog.ipAddress, '127.0.0.1');
  assert.equal(auditLog.userAgent, 'Password-change-test');
  assert.equal(JSON.stringify(auditLog.toObject()).includes(NEW_PASSWORD), false);
});

test('rejects an incorrect current password without changing the account', async () => {
  const user = await createUser();
  await createStoredRefreshToken(user._id);

  await assert.rejects(
    changeUserPassword({
      userId: user._id.toString(),
      input: {
        currentPassword: 'Wrong-Current-Password-123!',
        newPassword: NEW_PASSWORD,
      },
    }),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_CREDENTIALS' &&
      error.statusCode === 401,
  );

  const unchangedUser = await User.findById(user._id);

  assert.ok(unchangedUser);
  assert.equal(unchangedUser.tokenVersion, 0);
  assert.equal(unchangedUser.mustChangePassword, false);

  assert.equal(
    await RefreshToken.countDocuments({
      userId: user._id,
      revokedAt: null,
    }),
    1,
  );

  assert.equal(
    await ActivityLog.countDocuments({
      actorId: user._id,
      action: ActivityAction.PASSWORD_CHANGED,
    }),
    0,
  );
});

test('rejects an invalid user ID', async () => {
  await assert.rejects(
    changeUserPassword({
      userId: 'invalid-user-id',
      input: {
        currentPassword: CURRENT_PASSWORD,
        newPassword: NEW_PASSWORD,
      },
    }),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN' &&
      error.statusCode === 401,
  );
});

test('rejects a user that no longer exists', async () => {
  const userId = new mongoose.Types.ObjectId().toString();

  await assert.rejects(
    changeUserPassword({
      userId,
      input: {
        currentPassword: CURRENT_PASSWORD,
        newPassword: NEW_PASSWORD,
      },
    }),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN' &&
      error.statusCode === 401,
  );
});
