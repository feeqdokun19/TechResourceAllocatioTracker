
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

import { loginUser } from '../../src/modules/auth/services/auth.service.js';
import { AuthError } from '../../src/modules/auth/errors/auth.error.js';
import { verifyAccessToken, verifyRefreshToken } from '../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const TEST_URI = process.env.TRAT_TEST_MONGODB_URI;
const TEST_PASSWORD = 'Correct-Test-Password-123!';
const PASSWORD_HASH = await bcrypt.hash(TEST_PASSWORD, 4);

const createUser = async (
  overrides: Partial<{
    email: string;
    accountStatus: AccountStatus;
    employmentStatus: EmploymentStatus;
  }> = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Auth',
    lastName: 'Test',
    email: overrides.email ?? `${uniqueId}@example.test`,
    passwordHash: PASSWORD_HASH,
    employeeId: `TRAT-${uniqueId}`,
    role: UserRole.DEVELOPER,
    designation: 'Test Developer',
    accountStatus: overrides.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus: overrides.employmentStatus ?? EmploymentStatus.ACTIVE,
  });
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

test('logs in an active user and returns valid tokens without password hash', async () => {
  const user = await createUser();

  const result = await loginUser({
    email: user.email,
    password: TEST_PASSWORD,
  });

  assert.equal(result.user._id.toString(), user._id.toString());
  assert.equal('passwordHash' in result.user, false);

  assert.equal(
    verifyAccessToken(result.accessToken).sub,
    user._id.toString(),
  );

  assert.equal(
    verifyRefreshToken(result.refreshToken).sub,
    user._id.toString(),
  );

  assert.ok(result.user.lastLoginAt);
});

test('stores only the SHA-256 hash of the refresh token', async () => {
  const user = await createUser();

  const result = await loginUser({
    email: user.email,
    password: TEST_PASSWORD,
  });

  const expectedHash = createHash('sha256')
    .update(result.refreshToken)
    .digest('hex');

  const storedToken = await RefreshToken.findOne({
    userId: user._id,
  }).select('+tokenHash');

  assert.ok(storedToken);
  assert.equal(storedToken.tokenHash, expectedHash);
  assert.notEqual(storedToken.tokenHash, result.refreshToken);
});

test('rejects an unknown email with INVALID_CREDENTIALS', async () => {
  await assert.rejects(
    loginUser({
      email: 'unknown@example.test',
      password: TEST_PASSWORD,
    }),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_CREDENTIALS' &&
      error.statusCode === 401,
  );
});

test('rejects an incorrect password with INVALID_CREDENTIALS', async () => {
  const user = await createUser();

  await assert.rejects(
    loginUser({
      email: user.email,
      password: 'Wrong-Password-123!',
    }),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_CREDENTIALS' &&
      error.statusCode === 401,
  );
});

test('uses the same error message for unknown email and incorrect password', async () => {
  const user = await createUser();

  let unknownEmailError: unknown;
  let incorrectPasswordError: unknown;

  try {
    await loginUser({
      email: 'unknown@example.test',
      password: TEST_PASSWORD,
    });
  } catch (error) {
    unknownEmailError = error;
  }

  try {
    await loginUser({
      email: user.email,
      password: 'Wrong-Password-123!',
    });
  } catch (error) {
    incorrectPasswordError = error;
  }

  assert.ok(unknownEmailError instanceof AuthError);
  assert.ok(incorrectPasswordError instanceof AuthError);

  assert.equal(unknownEmailError.message, incorrectPasswordError.message);
  assert.equal(unknownEmailError.code, incorrectPasswordError.code);
  assert.equal(unknownEmailError.statusCode, incorrectPasswordError.statusCode);
});

test('rejects a pending account', async () => {
  const user = await createUser({
    accountStatus: AccountStatus.PENDING,
  });

  await assert.rejects(
    loginUser({
      email: user.email,
      password: TEST_PASSWORD,
    }),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'ACCOUNT_INACTIVE' &&
      error.statusCode === 403,
  );
});

test('rejects a suspended account', async () => {
  const user = await createUser({
    accountStatus: AccountStatus.SUSPENDED,
  });

  await assert.rejects(
    loginUser({
      email: user.email,
      password: TEST_PASSWORD,
    }),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'ACCOUNT_INACTIVE' &&
      error.statusCode === 403,
  );
});

test('rejects an account belonging to inactive employment', async () => {
  const user = await createUser({
    employmentStatus: EmploymentStatus.INACTIVE,
  });

  await assert.rejects(
    loginUser({
      email: user.email,
      password: TEST_PASSWORD,
    }),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'ACCOUNT_INACTIVE' &&
      error.statusCode === 403,
  );
});

test('does not create a refresh token after failed authentication', async () => {
  const user = await createUser();

  await assert.rejects(
    loginUser({
      email: user.email,
      password: 'Wrong-Password-123!',
    }),
  );

  assert.equal(
    await RefreshToken.countDocuments({ userId: user._id }),
    0,
  );
});


test('does not persist a refresh token when updating lastLoginAt fails', async () => {
  const user = await createUser();
  const db = mongoose.connection.db;

  assert.ok(db);

  // Force the lastLoginAt update to fail MongoDB document validation.
  await db.command({
    collMod: User.collection.name,
    validator: { lastLoginAt: null },
    validationLevel: 'strict',
    validationAction: 'error',
  });

  try {
    await assert.rejects(
      loginUser({
        email: user.email,
        password: TEST_PASSWORD,
      }),
    );

    assert.equal(
      await RefreshToken.countDocuments({ userId: user._id }),
      0,
    );

    const unchangedUser = await User.findById(user._id);
    assert.equal(unchangedUser?.lastLoginAt, null);
  } finally {
    // Restore the collection's normal validation rules.
    await db.command({
      collMod: User.collection.name,
      validator: {},
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }
});
