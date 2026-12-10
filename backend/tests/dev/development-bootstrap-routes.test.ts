import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';

import app from '../../src/app.js';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

const TEST_SECRET = 'development-bootstrap-test-secret-123456789';

const bootstrapUserInput = (suffix: string) => ({
  firstName: 'Development',
  lastName: 'RouteTest',
  email: `dev-route-${suffix}@example.test`,
  password: 'A-strong-test-password-123',
  employeeId: `DEV-ROUTE-${suffix}`,
  departmentId: null,
  designation: 'Software Developer',
  weeklyCapacityHours: 40,
});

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

  assert.equal(
    process.env.NODE_ENV,
    'development',
    'Development route tests require NODE_ENV=development.',
  );

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  process.env.DEV_BOOTSTRAP_SECRET = TEST_SECRET;
});

after(async () => {
  try {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
  } finally {
    await mongoose.disconnect();
    delete process.env.DEV_BOOTSTRAP_SECRET;
  }
});

const bootstrapRequest = (
  method: 'post' | 'patch',
  path: string,
  secret?: string,
) => {
  const req = request(app)[method](path);

  if (secret !== undefined) {
    req.set('x-dev-bootstrap-secret', secret);
  }

  return req;
};

test('development bootstrap endpoints reject missing and invalid secrets', async () => {
  const endpoints = [
    {
      method: 'post' as const,
      path: '/api/v1/dev/bootstrap-super-admin',
    },
    {
      method: 'post' as const,
      path: '/api/v1/dev/bootstrap-user',
    },
    {
      method: 'patch' as const,
      path: '/api/v1/dev/reset-user-password',
    },
    {
      method: 'patch' as const,
      path: '/api/v1/dev/reset-super-admin-password',
    },
  ];

  for (const endpoint of endpoints) {
    const missingSecret = await bootstrapRequest(
      endpoint.method,
      endpoint.path,
    ).send({});

    assert.equal(missingSecret.status, 401, endpoint.path);

    const invalidSecret = await bootstrapRequest(
      endpoint.method,
      endpoint.path,
      'incorrect-secret',
    ).send({});

    assert.equal(invalidSecret.status, 401, endpoint.path);
  }
});

test('initial Super Admin bootstrap creates one active Super Admin without exposing password hash', async () => {
  const response = await bootstrapRequest(
    'post',
    '/api/v1/dev/bootstrap-super-admin',
    TEST_SECRET,
  ).send(bootstrapUserInput('SUPERADMIN'));

  assert.equal(response.status, 201);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.user.role, UserRole.SUPER_ADMIN);
  assert.equal(
    response.body.data.user.accountStatus,
    AccountStatus.ACTIVE,
  );
  assert.equal('passwordHash' in response.body.data.user, false);

  const superAdmins = await User.find({
    role: UserRole.SUPER_ADMIN,
  });

  assert.equal(superAdmins.length, 1);
});

test('initial Super Admin bootstrap rejects a second Super Admin', async () => {
  const response = await bootstrapRequest(
    'post',
    '/api/v1/dev/bootstrap-super-admin',
    TEST_SECRET,
  ).send(bootstrapUserInput('SECOND-SUPERADMIN'));

  assert.equal(response.status, 409);

  const superAdminCount = await User.countDocuments({
    role: UserRole.SUPER_ADMIN,
  });

  assert.equal(superAdminCount, 1);
});

test('test-user bootstrap creates an active developer and rejects caller-supplied role', async () => {
  const response = await bootstrapRequest(
    'post',
    '/api/v1/dev/bootstrap-user',
    TEST_SECRET,
  ).send({
    ...bootstrapUserInput('DEVELOPER'),
    role: UserRole.SUPER_ADMIN,
    accountStatus: AccountStatus.ACTIVE,
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);

  const rejectedUser = await User.findOne({
    email: 'dev-route-developer@example.test',
  });

  assert.equal(rejectedUser, null);

  const validResponse = await bootstrapRequest(
    'post',
    '/api/v1/dev/bootstrap-user',
    TEST_SECRET,
  ).send(bootstrapUserInput('VALID-DEVELOPER'));

  assert.equal(validResponse.status, 201);
  assert.equal(validResponse.body.success, true);
  assert.equal(validResponse.body.data.role, UserRole.DEVELOPER);
  assert.equal(
    validResponse.body.data.accountStatus,
    AccountStatus.ACTIVE,
  );
  assert.equal('passwordHash' in validResponse.body.data, false);
});

test('test-user bootstrap returns conflict when no active Super Admin exists', async () => {
  const superAdmin = await User.findOne({
    role: UserRole.SUPER_ADMIN,
  });

  assert.ok(superAdmin);

  const previousStatus = superAdmin.accountStatus;

  try {
    superAdmin.accountStatus = AccountStatus.SUSPENDED;
    await superAdmin.save();

    const response = await bootstrapRequest(
      'post',
      '/api/v1/dev/bootstrap-user',
      TEST_SECRET,
    ).send(bootstrapUserInput('NO-ACTIVE-SUPERADMIN'));

    assert.equal(response.status, 409);
    assert.equal(response.body.success, false);

    const user = await User.findOne({
      email: 'dev-route-no-active-superadmin@example.test',
    });

    assert.equal(user, null);
  } finally {
    superAdmin.accountStatus = previousStatus;
    await superAdmin.save();
  }
});

test('password reset validates input and rejects unknown accounts', async () => {
  const invalid = await bootstrapRequest(
    'patch',
    '/api/v1/dev/reset-user-password',
    TEST_SECRET,
  ).send({
    email: 'not-an-email',
    newPassword: 'short',
  });

  assert.equal(invalid.status, 400);

  const missing = await bootstrapRequest(
    'patch',
    '/api/v1/dev/reset-user-password',
    TEST_SECRET,
  ).send({
    email: 'missing-developer@example.test',
    newPassword: 'A-new-strong-password-123',
  });

  assert.equal(missing.status, 404);
});

test('password reset changes developer password and revokes refresh sessions', async () => {
  const user = await User.create({
    ...bootstrapUserInput('PASSWORD-RESET'),
    password: undefined,
    passwordHash: await bcrypt.hash('Old-strong-password-123', 12),
    role: UserRole.DEVELOPER,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  const RefreshToken = mongoose.model('RefreshToken');

  const refreshToken = await RefreshToken.create({
    userId: user._id,
    tokenHash: 'development-route-test-token-hash',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    revokedAt: null,
  });

  const response = await bootstrapRequest(
    'patch',
    '/api/v1/dev/reset-user-password',
    TEST_SECRET,
  ).send({
    email: user.email,
    newPassword: 'A-new-strong-password-123',
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const updatedUser = await User.findById(user._id).select('+passwordHash');

  assert.ok(updatedUser);
  assert.ok(updatedUser.passwordChangedAt);
  assert.equal(
    await bcrypt.compare(
      'A-new-strong-password-123',
      updatedUser.passwordHash,
    ),
    true,
  );

  const updatedRefreshToken = await RefreshToken.findById(refreshToken._id);

  assert.ok(updatedRefreshToken?.revokedAt);
});

test('password reset refuses to change a non-DEVELOPER account', async () => {
  const admin = await User.create({
    ...bootstrapUserInput('PASSWORD-RESET-ADMIN'),
    password: undefined,
    passwordHash: await bcrypt.hash('Old-strong-password-123', 12),
    role: UserRole.ADMIN,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  const response = await bootstrapRequest(
    'patch',
    '/api/v1/dev/reset-user-password',
    TEST_SECRET,
  ).send({
    email: admin.email,
    newPassword: 'A-new-strong-password-123',
  });

  assert.equal(response.status, 403);

  const unchangedAdmin = await User.findById(admin._id).select('+passwordHash');

  assert.ok(unchangedAdmin);
  assert.equal(
    await bcrypt.compare(
      'Old-strong-password-123',
      unchangedAdmin.passwordHash,
    ),
    true,
  );
});


test('Super Admin password reset changes credentials and revokes refresh sessions', async () => {
  const suffix = new mongoose.Types.ObjectId().toString();

  const user = await User.findOne({
    role: UserRole.SUPER_ADMIN,
  });

  assert.ok(user, 'The bootstrap Super Admin should exist');

  const email = user.email;

  const RefreshToken = mongoose.model('RefreshToken');

  const refreshToken = await RefreshToken.create({
    userId: user._id,
    tokenHash: `super-admin-reset-token-${suffix}`,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    revokedAt: null,
  });

  const response = await bootstrapRequest(
    'patch',
    '/api/v1/dev/reset-super-admin-password',
    TEST_SECRET,
  ).send({
    email,
    newPassword: 'A-new-strong-password-123',
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const updatedUser = await User.findById(user._id).select('+passwordHash');

  assert.ok(updatedUser);
  assert.equal(updatedUser.role, UserRole.SUPER_ADMIN);
  assert.ok(updatedUser.passwordChangedAt);
  assert.equal(
    await bcrypt.compare(
      'A-new-strong-password-123',
      updatedUser.passwordHash,
    ),
    true,
  );

  const updatedRefreshToken = await RefreshToken.findById(refreshToken._id);
  assert.ok(updatedRefreshToken?.revokedAt);
});

for (const role of [UserRole.ADMIN, UserRole.DEVELOPER]) {
  test(
    `Super Admin password reset endpoint refuses ${role} accounts`,
    async () => {
      const suffix = new mongoose.Types.ObjectId().toString();
      const email = `wrong-role-${suffix}@example.test`;
      const oldPassword = 'Old-strong-password-123';

      const user = await User.create({
        ...bootstrapUserInput(`WRONG-ROLE-${suffix}`),
        email,
        password: undefined,
        passwordHash: await bcrypt.hash(oldPassword, 12),
        role,
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
      });

      const response = await bootstrapRequest(
        'patch',
        '/api/v1/dev/reset-super-admin-password',
        TEST_SECRET,
      ).send({
        email,
        newPassword: 'A-new-strong-password-123',
      });

      assert.equal(response.status, 403);

      const unchangedUser = await User.findById(user._id).select('+passwordHash');

      assert.ok(unchangedUser);
      assert.equal(unchangedUser.role, role);
      assert.equal(
        await bcrypt.compare(oldPassword, unchangedUser.passwordHash),
        true,
      );
    },
  );
}
