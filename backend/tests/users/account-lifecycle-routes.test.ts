
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../../src/app.js';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import RefreshToken from '../../src/modules/auth/models/refresh-token.model.js';

import ActivityLog, {
  ActivityAction,
} from '../../src/modules/audit/models/activity-log.model.js';

import { generateAccessToken } from '../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let superAdminId: mongoose.Types.ObjectId;
let superAdminToken: string;
let adminToken: string;

const validId = () => new mongoose.Types.ObjectId().toString();

const createUser = async (
  role: UserRole = UserRole.DEVELOPER,
  accountStatus: AccountStatus = AccountStatus.ACTIVE,
) => {
  const uniqueId = validId();

  return User.create({
    firstName: 'Lifecycle',
    lastName: 'Route Test',
    email: `${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `TRAT-${uniqueId}`,
    role,
    designation: 'Lifecycle Route Test User',
    accountStatus,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId: null,
  });
};

const createRefreshToken = async (
  userId: mongoose.Types.ObjectId,
) => {
  return RefreshToken.create({
    userId,
    tokenHash: `test-token-${validId()}`,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
};

const authenticatedPatch = (
  path: string,
  token = superAdminToken,
) => {
  return request(app)
    .patch(path)
    .set('Authorization', `Bearer ${token}`);
};

before(async () => {
  assert.ok(
    mongoUri,
    'TRAT_TEST_MONGODB_URI must be configured.',
  );

  const parsedUri = new URL(mongoUri);

  assert.equal(
    parsedUri.pathname.slice(1),
    TEST_DATABASE,
    'Tests must only use the dedicated test database.',
  );

  assert.equal(
    parsedUri.searchParams.get('replicaSet'),
    'rs0',
    'MongoDB replica set rs0 is required.',
  );

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  const superAdmin = await createUser(UserRole.SUPER_ADMIN);
  const admin = await createUser(UserRole.ADMIN);

  superAdminId = superAdmin._id;
  superAdminToken = generateAccessToken(superAdminId.toString());
  adminToken = generateAccessToken(admin._id.toString());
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

test('rejects unauthenticated requests to all account lifecycle endpoints', async () => {
  const userId = validId();

  const responses = await Promise.all([
    request(app).patch(`/api/v1/users/${userId}/suspend`),
    request(app).patch(`/api/v1/users/${userId}/disable`),
    request(app).patch(`/api/v1/users/${userId}/restore`),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
  }
});

test('rejects account lifecycle requests from ADMIN', async () => {
  const userId = validId();

  const responses = await Promise.all([
    authenticatedPatch(`/api/v1/users/${userId}/suspend`, adminToken),
    authenticatedPatch(`/api/v1/users/${userId}/disable`, adminToken),
    authenticatedPatch(`/api/v1/users/${userId}/restore`, adminToken),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 403);
    assert.equal(response.body.success, false);
  }
});

test('rejects invalid user IDs for all lifecycle endpoints', async () => {
  const responses = await Promise.all([
    authenticatedPatch('/api/v1/users/invalid-id/suspend'),
    authenticatedPatch('/api/v1/users/invalid-id/disable'),
    authenticatedPatch('/api/v1/users/invalid-id/restore'),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
  }
});

test('SUPER_ADMIN suspends an account through the API', async () => {
  const target = await createUser();
  const refreshToken = await createRefreshToken(target._id);

  const response = await authenticatedPatch(
    `/api/v1/users/${target._id}/suspend`,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(
    response.body.data.accountStatus,
    AccountStatus.SUSPENDED,
  );
  assert.equal('passwordHash' in response.body.data, false);

  const updatedUser = await User.findById(target._id);
  const updatedToken = await RefreshToken.findById(refreshToken._id);

  assert.equal(updatedUser?.accountStatus, AccountStatus.SUSPENDED);
  assert.ok(updatedToken?.revokedAt);

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.ACCOUNT_SUSPENDED,
    resourceId: target._id,
  });

  assert.ok(auditLog);
});

test('SUPER_ADMIN disables an account through the API', async () => {
  const target = await createUser();
  const refreshToken = await createRefreshToken(target._id);

  const response = await authenticatedPatch(
    `/api/v1/users/${target._id}/disable`,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(
    response.body.data.accountStatus,
    AccountStatus.DISABLED,
  );

  const updatedUser = await User.findById(target._id);
  const updatedToken = await RefreshToken.findById(refreshToken._id);

  assert.equal(updatedUser?.accountStatus, AccountStatus.DISABLED);
  assert.ok(updatedToken?.revokedAt);

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.ACCOUNT_DISABLED,
    resourceId: target._id,
  });

  assert.ok(auditLog);
});

test('SUPER_ADMIN restores suspended and disabled accounts through the API', async () => {
  const suspendedUser = await createUser(
    UserRole.DEVELOPER,
    AccountStatus.SUSPENDED,
  );

  const disabledUser = await createUser(
    UserRole.DEVELOPER,
    AccountStatus.DISABLED,
  );

  const suspendedResponse = await authenticatedPatch(
    `/api/v1/users/${suspendedUser._id}/restore`,
  );

  const disabledResponse = await authenticatedPatch(
    `/api/v1/users/${disabledUser._id}/restore`,
  );

  assert.equal(suspendedResponse.status, 200);
  assert.equal(suspendedResponse.body.success, true);
  assert.equal(
    suspendedResponse.body.data.accountStatus,
    AccountStatus.ACTIVE,
  );

  assert.equal(disabledResponse.status, 200);
  assert.equal(disabledResponse.body.success, true);
  assert.equal(
    disabledResponse.body.data.accountStatus,
    AccountStatus.ACTIVE,
  );

  const auditLogs = await ActivityLog.countDocuments({
    action: ActivityAction.ACCOUNT_RESTORED,
    resourceId: {
      $in: [suspendedUser._id, disabledUser._id],
    },
  });

  assert.equal(auditLogs, 2);
});

test('rejects attempts to suspend a pending account', async () => {
  const target = await createUser(
    UserRole.DEVELOPER,
    AccountStatus.PENDING,
  );

  const response = await authenticatedPatch(
    `/api/v1/users/${target._id}/suspend`,
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);

  const unchanged = await User.findById(target._id);

  assert.equal(unchanged?.accountStatus, AccountStatus.PENDING);
});

test('rejects SUPER_ADMIN from managing their own account', async () => {
  const response = await authenticatedPatch(
    `/api/v1/users/${superAdminId}/suspend`,
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);

  const unchanged = await User.findById(superAdminId);

  assert.equal(unchanged?.accountStatus, AccountStatus.ACTIVE);
});
