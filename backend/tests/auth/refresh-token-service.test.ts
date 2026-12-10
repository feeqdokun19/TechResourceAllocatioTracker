import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import RefreshToken from '../../src/modules/auth/models/refresh-token.model.js';

import { rotateRefreshToken } from '../../src/modules/auth/services/refresh-token.service.js';
import { logoutUser } from '../../src/modules/auth/services/logout.service.js';
import { AuthError } from '../../src/modules/auth/errors/auth.error.js';

import {
  generateRefreshToken,
  verifyRefreshToken,
} from '../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const TEST_URI = process.env.TRAT_TEST_MONGODB_URI;

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

const createUser = async (
  overrides: Partial<{
    accountStatus: AccountStatus;
    employmentStatus: EmploymentStatus;
    tokenVersion: number;
  }> = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Refresh',
    lastName: 'Test',
    email: `${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `TRAT-${uniqueId}`,
    role: UserRole.DEVELOPER,
    designation: 'Test Developer',
    accountStatus: overrides.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus: overrides.employmentStatus ?? EmploymentStatus.ACTIVE,
    tokenVersion: overrides.tokenVersion ?? 0,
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
});

beforeEach(async () => {
  await User.deleteMany({});
  await RefreshToken.deleteMany({});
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

test('rotates a valid refresh token and revokes the previous token', async () => {
  const user = await createUser();
  const originalToken = await createStoredRefreshToken(user._id);

  const result = await rotateRefreshToken(originalToken);

  assert.equal(result.user._id.toString(), user._id.toString());
  assert.equal('passwordHash' in result.user, false);
  assert.equal(
    verifyRefreshToken(result.refreshToken).sub,
    user._id.toString(),
  );

  const originalRecord = await RefreshToken.findOne({
    tokenHash: hashToken(originalToken),
  }).select('+tokenHash');

  const replacementRecord = await RefreshToken.findOne({
    tokenHash: hashToken(result.refreshToken),
  }).select('+tokenHash');

  assert.ok(originalRecord?.revokedAt);
  assert.equal(
    originalRecord?.replacedByTokenId?.toString(),
    replacementRecord?._id.toString(),
  );
  assert.ok(replacementRecord);
  assert.equal(replacementRecord.revokedAt, null);
});

test('rejects reuse of a rotated token and revokes remaining active sessions', async () => {
  const user = await createUser();
  const originalToken = await createStoredRefreshToken(user._id);

  const result = await rotateRefreshToken(originalToken);

  await assert.rejects(
    rotateRefreshToken(originalToken),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'TOKEN_REPLAY' &&
      error.statusCode === 401,
  );

  const activeTokens = await RefreshToken.countDocuments({
    userId: user._id,
    revokedAt: null,
  });

  assert.equal(activeTokens, 0);

  const replacementRecord = await RefreshToken.findOne({
    tokenHash: hashToken(result.refreshToken),
  }).select('+tokenHash');

  assert.ok(replacementRecord?.revokedAt);
});

test('rejects a validly signed token with no stored record as replay', async () => {
  const user = await createUser();

  const activeToken = await createStoredRefreshToken(user._id);
  const unknownToken = generateRefreshToken(user._id.toString());

  await assert.rejects(
    rotateRefreshToken(unknownToken),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'TOKEN_REPLAY' &&
      error.statusCode === 401,
  );

  const activeRecord = await RefreshToken.findOne({
    tokenHash: hashToken(activeToken),
  }).select('+tokenHash');

  assert.ok(activeRecord?.revokedAt);
});

test('rejects a token that has expired at the JWT level', async () => {
  const user = await createUser();

  const expiredToken = jwt.sign(
    { tokenType: 'refresh' },
    process.env.JWT_REFRESH_SECRET!,
    {
      algorithm: 'HS256',
      subject: user._id.toString(),
      issuer: 'trat-api',
      audience: 'trat-client',
      expiresIn: -1,
    },
  );

  await new Promise((resolve) => setTimeout(resolve, 20));

  await assert.rejects(
    rotateRefreshToken(expiredToken),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN' &&
      error.statusCode === 401,
  );
});

test('rejects a token that has expired in the database', async () => {
  const user = await createUser();
  const token = await createStoredRefreshToken(user._id);

  await RefreshToken.updateOne(
    { tokenHash: hashToken(token) },
    { $set: { expiresAt: new Date(Date.now() - 60_000) } },
  );

  await assert.rejects(
    rotateRefreshToken(token),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN' &&
      error.statusCode === 401,
  );
});

test('rejects an outdated token version and revokes remaining sessions', async () => {
  const user = await createUser({ tokenVersion: 1 });

  const outdatedToken = await createStoredRefreshToken(user._id, 0);
  const currentToken = await createStoredRefreshToken(user._id, 1);

  await assert.rejects(
    rotateRefreshToken(outdatedToken),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN' &&
      error.statusCode === 401,
  );

  const activeTokens = await RefreshToken.countDocuments({
    userId: user._id,
    revokedAt: null,
  });

  assert.equal(activeTokens, 0);

  const outdatedRecord = await RefreshToken.findOne({
    tokenHash: hashToken(outdatedToken),
  }).select('+tokenHash');

  const currentRecord = await RefreshToken.findOne({
    tokenHash: hashToken(currentToken),
  }).select('+tokenHash');

  assert.ok(outdatedRecord?.revokedAt);
  assert.ok(currentRecord?.revokedAt);
});

test('issues replacement tokens using the current token version', async () => {
  const user = await createUser({ tokenVersion: 3 });
  const originalToken = await createStoredRefreshToken(user._id, 3);

  const result = await rotateRefreshToken(originalToken);

  assert.equal(verifyRefreshToken(result.refreshToken).tokenVersion, 3);
});

test('rejects refresh for an inactive account and revokes its sessions', async () => {
  const user = await createUser();
  const token = await createStoredRefreshToken(user._id);

  await User.updateOne(
    { _id: user._id },
    { $set: { accountStatus: AccountStatus.SUSPENDED } },
  );

  await assert.rejects(
    rotateRefreshToken(token),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'ACCOUNT_INACTIVE' &&
      error.statusCode === 403,
  );

  const storedToken = await RefreshToken.findOne({
    tokenHash: hashToken(token),
  }).select('+tokenHash');

  assert.ok(storedToken?.revokedAt);
});

test('logout revokes the matching refresh token', async () => {
  const user = await createUser();
  const token = await createStoredRefreshToken(user._id);

  await logoutUser(token);

  const storedToken = await RefreshToken.findOne({
    tokenHash: hashToken(token),
  }).select('+tokenHash');

  assert.ok(storedToken?.revokedAt);
});

test('repeated logout does not fail or change an already revoked token', async () => {
  const user = await createUser();
  const token = await createStoredRefreshToken(user._id);

  await logoutUser(token);

  const firstRecord = await RefreshToken.findOne({
    tokenHash: hashToken(token),
  }).select('+tokenHash');

  assert.ok(firstRecord?.revokedAt);

  const firstRevokedAt = firstRecord.revokedAt.getTime();

  await logoutUser(token);

  const secondRecord = await RefreshToken.findOne({
    tokenHash: hashToken(token),
  }).select('+tokenHash');

  assert.equal(secondRecord?.revokedAt?.getTime(), firstRevokedAt);
});

test('logout rejects an empty token', async () => {
  await assert.rejects(
    logoutUser(''),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN' &&
      error.statusCode === 401,
  );
});

test('logout rejects an invalid token', async () => {
  await assert.rejects(
    logoutUser('not-a-valid-jwt'),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN' &&
      error.statusCode === 401,
  );
});

test('concurrent rotation requests cannot create multiple active replacements', async () => {
  const user = await createUser();
  const originalToken = await createStoredRefreshToken(user._id);

  const results = await Promise.allSettled([
    rotateRefreshToken(originalToken),
    rotateRefreshToken(originalToken),
  ]);

  const successfulResults = results.filter(
    (result) => result.status === 'fulfilled',
  );

  const rejectedResults = results.filter(
    (result) => result.status === 'rejected',
  );

  assert.equal(successfulResults.length, 1);
  assert.equal(rejectedResults.length, 1);

  const activeTokens = await RefreshToken.countDocuments({
    userId: user._id,
    revokedAt: null,
  });

  assert.ok(activeTokens <= 1);
});
