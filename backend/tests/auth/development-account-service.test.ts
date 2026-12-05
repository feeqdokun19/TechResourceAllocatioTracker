import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User, { UserRole, AccountStatus, EmploymentStatus } from '../../src/modules/users/models/user.model.js';
import RefreshToken from '../../src/modules/auth/models/refresh-token.model.js';
import { resetDevelopmentAccountPassword } from '../../src/modules/dev/services/development-account.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const TEST_URI = process.env.TRAT_TEST_MONGODB_URI;

const OLD_PASSWORD = 'Old-Development-Password-123!';
const NEW_PASSWORD = 'New-Development-Password-456!';

let userId: mongoose.Types.ObjectId;
let userEmail: string;

const createFixture = async () => {
  const uniqueId = new mongoose.Types.ObjectId().toString();
  userEmail = `${uniqueId}@example.test`;

  const passwordHash = await bcrypt.hash(OLD_PASSWORD, 4);

  const user = await User.create({
    firstName: 'Development',
    lastName: 'Test',
    email: userEmail,
    passwordHash,
    employeeId: `DEV-${uniqueId}`,
    role: UserRole.DEVELOPER,
    designation: 'Test Developer',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  userId = user._id;

  await RefreshToken.create([
    {
      userId,
      tokenHash: `active-token-${uniqueId}`,
      expiresAt: new Date(Date.now() + 86400000),
    },
    {
      userId,
      tokenHash: `second-token-${uniqueId}`,
      expiresAt: new Date(Date.now() + 86400000),
    },
  ]);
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
  await createFixture();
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

test('changes the password and revokes every active refresh session', async () => {
  const result = await resetDevelopmentAccountPassword(
    userEmail,
    NEW_PASSWORD,
  );

  assert.equal(result.email, userEmail);
  assert.ok(result.passwordChangedAt instanceof Date);

  const updatedUser = await User.findById(userId).select('+passwordHash');

  assert.ok(updatedUser);
  assert.equal(
    await bcrypt.compare(NEW_PASSWORD, updatedUser.passwordHash),
    true,
  );
  assert.equal(
    await bcrypt.compare(OLD_PASSWORD, updatedUser.passwordHash),
    false,
  );
  assert.equal(
    updatedUser.passwordChangedAt?.getTime(),
    result.passwordChangedAt.getTime(),
  );

  const activeSessions = await RefreshToken.countDocuments({
    userId,
    revokedAt: null,
  });

  assert.equal(activeSessions, 0);

  const revokedSessions = await RefreshToken.countDocuments({
    userId,
    revokedAt: { $ne: null },
  });

  assert.equal(revokedSessions, 2);
});

for (const role of [UserRole.ADMIN, UserRole.SUPER_ADMIN]) {
  test(
    `rejects development password resets for ${role} accounts without changing credentials or sessions`,
    async () => {
      const uniqueId = new mongoose.Types.ObjectId().toString();
      const privilegedEmail = `${uniqueId}@example.test`;
      const originalPasswordHash = await bcrypt.hash(OLD_PASSWORD, 4);

      const privilegedUser = await User.create({
        firstName: 'Privileged',
        lastName: 'Account',
        email: privilegedEmail,
        passwordHash: originalPasswordHash,
        employeeId: `PRIV-${uniqueId}`,
        role,
        designation: 'Privileged Test Account',
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
      });

      await RefreshToken.create({
        userId: privilegedUser._id,
        tokenHash: `privileged-token-${uniqueId}`,
        expiresAt: new Date(Date.now() + 86400000),
      });

      await assert.rejects(
        resetDevelopmentAccountPassword(privilegedEmail, NEW_PASSWORD),
        /Only DEVELOPER accounts/,
      );

      const unchangedUser = await User.findById(
        privilegedUser._id,
      ).select('+passwordHash');

      assert.ok(unchangedUser);
      assert.equal(unchangedUser.passwordHash, originalPasswordHash);
      assert.equal(
        await bcrypt.compare(OLD_PASSWORD, unchangedUser.passwordHash),
        true,
      );
      assert.equal(
        await bcrypt.compare(NEW_PASSWORD, unchangedUser.passwordHash),
        false,
      );

      const activeSessions = await RefreshToken.countDocuments({
        userId: privilegedUser._id,
        revokedAt: null,
      });

      assert.equal(activeSessions, 1);
    },
  );
}

test('rolls back the password update when refresh-session revocation fails', async () => {
  const originalUpdateMany = RefreshToken.updateMany;

  try {
    RefreshToken.updateMany = (async () => {
      throw new Error('Forced refresh-session revocation failure.');
    }) as typeof RefreshToken.updateMany;

    await assert.rejects(
      resetDevelopmentAccountPassword(userEmail, NEW_PASSWORD),
      /Forced refresh-session revocation failure/,
    );
  } finally {
    RefreshToken.updateMany = originalUpdateMany;
  }

  const unchangedUser = await User.findById(userId).select('+passwordHash');

  assert.ok(unchangedUser);
  assert.equal(
    await bcrypt.compare(OLD_PASSWORD, unchangedUser.passwordHash),
    true,
  );
  assert.equal(
    await bcrypt.compare(NEW_PASSWORD, unchangedUser.passwordHash),
    false,
  );

  const activeSessions = await RefreshToken.countDocuments({
    userId,
    revokedAt: null,
  });

  assert.equal(activeSessions, 2);
});
