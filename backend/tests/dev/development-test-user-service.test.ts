import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import ActivityLog, {
  ActivityAction,
} from '../../src/modules/audit/models/activity-log.model.js';

import {
  createDevelopmentTestUser,
} from '../../src/modules/dev/services/development-test-user.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let superAdminId: mongoose.Types.ObjectId;

before(async () => {
  assert.ok(mongoUri, 'TRAT_TEST_MONGODB_URI must be configured.');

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

  const superAdmin = await User.create({
    firstName: 'Development',
    lastName: 'SuperAdmin',
    email: 'dev-test-user-superadmin@example.test',
    passwordHash: 'test-password-hash',
    employeeId: 'DEV-TEST-USER-SUPERADMIN',
    role: UserRole.SUPER_ADMIN,
    designation: 'System Administrator',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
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

const testUserInput = (suffix: string) => ({
  firstName: 'Development',
  lastName: 'Developer',
  email: `dev-test-user-${suffix}@example.test`,
  password: 'A-strong-test-password-123',
  employeeId: `DEV-TEST-USER-${suffix}`,
  departmentId: null,
  designation: 'Software Developer',
  weeklyCapacityHours: 40,
});

test('development test-user creation activates the account and records an audit event', async () => {
  const createdUser = await createDevelopmentTestUser(testUserInput('SUCCESS')
  );

  assert.equal(createdUser.email, 'dev-test-user-success@example.test');
  assert.equal(createdUser.role, UserRole.DEVELOPER);
  assert.equal(createdUser.accountStatus, AccountStatus.ACTIVE);
  assert.equal(
    createdUser.activatedBy?.toString(),
    superAdminId.toString(),
  );
  assert.ok(createdUser.activatedAt);
  assert.equal('passwordHash' in createdUser, false);

  const log = await ActivityLog.findOne({
    action: ActivityAction.ACCOUNT_ACTIVATED,
    resourceId: createdUser._id,
  });

  assert.ok(log);
  assert.equal(log.actorId.toString(), superAdminId.toString());
  assert.equal(log.targetUserId?.toString(), createdUser._id.toString());
  assert.equal(log.resourceType, 'USER');
  assert.equal(log.resourceId.toString(), createdUser._id.toString());
  assert.equal(log.metadata['role'], UserRole.DEVELOPER);
  assert.equal(
    log.metadata['previousAccountStatus'],
    AccountStatus.PENDING,
  );
  assert.equal(
    log.metadata['newAccountStatus'],
    AccountStatus.ACTIVE,
  );
});

test('development test-user creation rolls back when activation audit logging fails', async () => {
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error('Forced development account audit failure.');
    }) as typeof ActivityLog.create;

    await assert.rejects(
      createDevelopmentTestUser(
        testUserInput('ROLLBACK'),
      ),
      /Forced development account audit failure/,
    );

    const user = await User.findOne({
      email: 'dev-test-user-ROLLBACK@example.test',
    });

    assert.equal(
      user,
      null,
      'The new account must not persist when activation audit logging fails.',
    );

    const activationLogs = await ActivityLog.find({
      action: ActivityAction.ACCOUNT_ACTIVATED,
      description: 'DEVELOPER account activated.',
    });

    assert.equal(
      activationLogs.length,
      1,
      'Only the successful account activation audit event should remain.',
    );
  } finally {
    ActivityLog.create = originalCreate;
  }
});

test('development test-user creation rejects when no active Super Admin exists', async () => {
  const superAdmin = await User.findById(superAdminId);

  assert.ok(superAdmin);

  const previousStatus = superAdmin.accountStatus;

  try {
    superAdmin.accountStatus = AccountStatus.SUSPENDED;
    await superAdmin.save();

    await assert.rejects(
      createDevelopmentTestUser(testUserInput('NO-SUPERADMIN')),
      /active SUPER_ADMIN account is required/,
    );

    const user = await User.findOne({
      email: 'dev-test-user-no-superadmin@example.test',
    });

    assert.equal(
      user,
      null,
      'A developer account must not be created without an active Super Admin.',
    );
  } finally {
    superAdmin.accountStatus = previousStatus;
    await superAdmin.save();
  }
});
