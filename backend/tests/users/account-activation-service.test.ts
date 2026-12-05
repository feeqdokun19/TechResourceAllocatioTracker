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
  activateAdministrativeAccount,
} from '../../src/modules/users/services/account-activation.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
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
    firstName: 'Test',
    lastName: 'Account',
    email: `${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `TRAT-${uniqueId}`,
    role: overrides.role ?? UserRole.DEVELOPER,
    designation: 'Test Employee',
    accountStatus:
      overrides.accountStatus ?? AccountStatus.PENDING,
    employmentStatus:
      overrides.employmentStatus ?? EmploymentStatus.ACTIVE,
  });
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
    'MongoDB replica set rs0 is required for transaction tests.',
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

test(
  'SUPER_ADMIN activates a pending DEVELOPER account and creates an audit log',
  async () => {
    const target = await createUser({
      role: UserRole.DEVELOPER,
    });

    const result = await activateAdministrativeAccount(
      target._id.toString(),
      superAdminId.toString(),
      UserRole.SUPER_ADMIN,
    );

    assert.equal(result.accountStatus, AccountStatus.ACTIVE);
    assert.equal(
      result.activatedBy?.toString(),
      superAdminId.toString(),
    );
    assert.ok(result.activatedAt);
    assert.equal('passwordHash' in result, false);

    const auditLog = await ActivityLog.findOne({
      action: ActivityAction.ACCOUNT_ACTIVATED,
      resourceId: target._id,
    });

    assert.ok(auditLog);
    assert.equal(
      auditLog.actorId.toString(),
      superAdminId.toString(),
    );
    assert.equal(
      auditLog.targetUserId?.toString(),
      target._id.toString(),
    );
    assert.equal(auditLog.resourceType, 'USER');
    assert.equal(
      auditLog.metadata?.previousAccountStatus,
      AccountStatus.PENDING,
    );
    assert.equal(
      auditLog.metadata?.newAccountStatus,
      AccountStatus.ACTIVE,
    );
  },
);

for (const role of [
  UserRole.ADMIN,
  UserRole.MINI_ADMIN,
  UserRole.RESOURCE_MANAGER,
  UserRole.DEVELOPER,
  UserRole.STAKEHOLDER,
]) {
  test(
    `SUPER_ADMIN can activate a pending ${role} account`,
    async () => {
      const target = await createUser({ role });

      const result = await activateAdministrativeAccount(
        target._id.toString(),
        superAdminId.toString(),
        UserRole.SUPER_ADMIN,
      );

      assert.equal(result.role, role);
      assert.equal(result.accountStatus, AccountStatus.ACTIVE);
    },
  );
}

test('rejects activation by a non-SUPER_ADMIN', async () => {
  const target = await createUser();

  await assert.rejects(
    activateAdministrativeAccount(
      target._id.toString(),
      superAdminId.toString(),
      UserRole.ADMIN,
    ),
    /Only SUPER_ADMIN/,
  );

  const unchanged = await User.findById(target._id);

  assert.equal(
    unchanged?.accountStatus,
    AccountStatus.PENDING,
  );
});

test(
  'rejects an ADMIN whose ID is supplied with the SUPER_ADMIN role',
  async () => {
    const admin = await createUser({
      role: UserRole.ADMIN,
      accountStatus: AccountStatus.ACTIVE,
    });

    const target = await createUser();

    await assert.rejects(
      activateAdministrativeAccount(
        target._id.toString(),
        admin._id.toString(),
        UserRole.SUPER_ADMIN,
      ),
      /Only an active SUPER_ADMIN/,
    );

    const unchanged = await User.findById(target._id);

    assert.equal(
      unchanged?.accountStatus,
      AccountStatus.PENDING,
    );
  },
);

test(
  'rejects a SUPER_ADMIN whose account is suspended',
  async () => {
    await User.updateOne(
      { _id: superAdminId },
      { $set: { accountStatus: AccountStatus.SUSPENDED } },
    );

    try {
      const target = await createUser();

      await assert.rejects(
        activateAdministrativeAccount(
          target._id.toString(),
          superAdminId.toString(),
          UserRole.SUPER_ADMIN,
        ),
        /Only an active SUPER_ADMIN/,
      );

      const unchanged = await User.findById(target._id);

      assert.equal(
        unchanged?.accountStatus,
        AccountStatus.PENDING,
      );
    } finally {
      await User.updateOne(
        { _id: superAdminId },
        { $set: { accountStatus: AccountStatus.ACTIVE } },
      );
    }
  },
);

test(
  'rejects a SUPER_ADMIN with inactive employment',
  async () => {
    await User.updateOne(
      { _id: superAdminId },
      { $set: { employmentStatus: EmploymentStatus.INACTIVE } },
    );

    try {
      const target = await createUser();

      await assert.rejects(
        activateAdministrativeAccount(
          target._id.toString(),
          superAdminId.toString(),
          UserRole.SUPER_ADMIN,
        ),
        /Only an active SUPER_ADMIN/,
      );

      const unchanged = await User.findById(target._id);

      assert.equal(
        unchanged?.accountStatus,
        AccountStatus.PENDING,
      );
    } finally {
      await User.updateOne(
        { _id: superAdminId },
        { $set: { employmentStatus: EmploymentStatus.ACTIVE } },
      );
    }
  },
);

test('rejects self-activation', async () => {
  await assert.rejects(
    activateAdministrativeAccount(
      superAdminId.toString(),
      superAdminId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /cannot activate your own account/,
  );
});

test('rejects an invalid target user ID', async () => {
  await assert.rejects(
    activateAdministrativeAccount(
      'invalid-id',
      superAdminId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /Invalid user ID/,
  );
});

test('rejects an invalid activating user ID', async () => {
  const target = await createUser();

  await assert.rejects(
    activateAdministrativeAccount(
      target._id.toString(),
      'invalid-id',
      UserRole.SUPER_ADMIN,
    ),
    /Invalid activating user ID/,
  );
});

test('rejects a nonexistent target account', async () => {
  const nonexistentId = new mongoose.Types.ObjectId();

  await assert.rejects(
    activateAdministrativeAccount(
      nonexistentId.toString(),
      superAdminId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /User account not found/,
  );
});

test('rejects an account that is not PENDING', async () => {
  const target = await createUser({
    accountStatus: AccountStatus.ACTIVE,
  });

  await assert.rejects(
    activateAdministrativeAccount(
      target._id.toString(),
      superAdminId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /Only pending administrative accounts/,
  );

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.ACCOUNT_ACTIVATED,
    resourceId: target._id,
  });

  assert.equal(auditLog, null);
});


test('activation rolls back when audit logging fails', async () => {
  const target = await createUser();
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error(
        'Forced audit-log failure for account activation test.',
      );
    }) as typeof ActivityLog.create;

    await assert.rejects(
      activateAdministrativeAccount(
        target._id.toString(),
        superAdminId.toString(),
        UserRole.SUPER_ADMIN,
      ),
      /Forced audit-log failure for account activation test/,
    );
  } finally {
    ActivityLog.create = originalCreate;
  }

  const unchanged = await User.findById(target._id);

  assert.equal(
    unchanged?.accountStatus,
    AccountStatus.PENDING,
  );
  assert.equal(unchanged?.activatedBy, null);
  assert.equal(unchanged?.activatedAt, null);

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.ACCOUNT_ACTIVATED,
    resourceId: target._id,
  });

  assert.equal(auditLog, null);
});
