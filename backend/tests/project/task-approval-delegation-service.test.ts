import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import Project, {
  ProjectPriority,
  ProjectStatus,
} from '../../src/modules/projects/models/project.model.js';

import TaskApprovalDelegation from '../../src/modules/tasks/models/task-approval-delegation.model.js';

import ActivityLog, {
  ActivityAction,
} from '../../src/modules/audit/models/activity-log.model.js';

import {
  grantTaskApprovalDelegation,
  revokeTaskApprovalDelegation,
} from '../../src/modules/tasks/services/task-approval-delegation.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let superAdminId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let miniAdminId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let resourceManagerId: mongoose.Types.ObjectId;
let inactiveResourceManagerId: mongoose.Types.ObjectId;
let projectId: mongoose.Types.ObjectId;

let sequence = 0;

const createUser = async (
  role: UserRole,
  suffix: string,
  options: {
    accountStatus?: AccountStatus;
    employmentStatus?: EmploymentStatus;
  } = {},
) => {
  sequence += 1;

  return User.create({
    firstName: 'Delegation',
    lastName: 'Test',
    email: `delegation-${suffix}-${sequence}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `DELEGATION-${suffix}-${sequence}`,
    role,
    designation: 'Test Position',
    accountStatus: options.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus:
      options.employmentStatus ?? EmploymentStatus.ACTIVE,
  });
};

const grantInput = (
  actorId: mongoose.Types.ObjectId,
  actorRole: UserRole,
  delegatedUserId = resourceManagerId,
) => ({
  projectId: projectId.toString(),
  delegatedUserId: delegatedUserId.toString(),
  actorId: actorId.toString(),
  actorRole,
});

const revokeInput = (
  actorId: mongoose.Types.ObjectId,
  actorRole: UserRole,
  delegatedUserId = resourceManagerId,
  revocationReason = 'Approval responsibility changed.',
) => ({
  ...grantInput(actorId, actorRole, delegatedUserId),
  revocationReason,
});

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

  const superAdmin = await createUser(
    UserRole.SUPER_ADMIN,
    'super-admin',
  );
  const admin = await createUser(UserRole.ADMIN, 'admin');
  const miniAdmin = await createUser(
    UserRole.MINI_ADMIN,
    'mini-admin',
  );
  const developer = await createUser(
    UserRole.DEVELOPER,
    'developer',
  );
  const resourceManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'resource-manager',
  );
  const inactiveResourceManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'inactive-resource-manager',
    { accountStatus: AccountStatus.SUSPENDED },
  );

  const project = await Project.create({
    name: 'Approval Delegation Test Project',
    code: 'APPROVAL-DELEGATION-TEST',
    description: 'Task approval delegation integration tests.',
    departmentId: new mongoose.Types.ObjectId(),
    ownerId: superAdmin._id,
    createdBy: superAdmin._id,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
    status: ProjectStatus.ACTIVE,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: [],
  });

  superAdminId = superAdmin._id;
  adminId = admin._id;
  miniAdminId = miniAdmin._id;
  developerId = developer._id;
  resourceManagerId = resourceManager._id;
  inactiveResourceManagerId = inactiveResourceManager._id;
  projectId = project._id;

  await TaskApprovalDelegation.syncIndexes();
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

test('SUPER_ADMIN can grant an approval delegation', async () => {
  const delegation = await grantTaskApprovalDelegation(
    grantInput(superAdminId, UserRole.SUPER_ADMIN),
  );

  assert.ok(delegation._id);
  assert.equal(delegation.projectId.toString(), projectId.toString());
  assert.equal(
    delegation.delegatedUserId.toString(),
    resourceManagerId.toString(),
  );
  assert.equal(delegation.revokedAt, null);
});

test('ADMIN who is not the project owner cannot grant an approval delegation', async () => {
  const secondResourceManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'second-resource-manager',
  );

  await assert.rejects(
    grantTaskApprovalDelegation(
      grantInput(adminId, UserRole.ADMIN, secondResourceManager._id),
    ),
    /Only the project owner can manage task approval delegations/,
  );
});

test('MINI_ADMIN cannot grant an approval delegation', async () => {
  await assert.rejects(
    grantTaskApprovalDelegation(
      grantInput(miniAdminId, UserRole.MINI_ADMIN),
    ),
    /Only the project owner can manage task approval delegations/
  );
});

test('DEVELOPER cannot revoke an approval delegation', async () => {
  await assert.rejects(
    revokeTaskApprovalDelegation(
      revokeInput(developerId, UserRole.DEVELOPER),
    ),
    /Only the project owner can manage task approval delegations/,
  );
});

test('a DEVELOPER cannot receive an approval delegation', async () => {
  await assert.rejects(
    grantTaskApprovalDelegation(
      grantInput(superAdminId, UserRole.SUPER_ADMIN, developerId),
    ),
    /Only RESOURCE_MANAGER accounts/,
  );
});

test('an inactive RESOURCE_MANAGER cannot receive a delegation', async () => {
  await assert.rejects(
    grantTaskApprovalDelegation(
      grantInput(
        superAdminId,
        UserRole.SUPER_ADMIN,
        inactiveResourceManagerId,
      ),
    ),
    /active account and active employment/,
  );
});

test('duplicate active delegation is rejected', async () => {
  await assert.rejects(
    grantTaskApprovalDelegation(
      grantInput(superAdminId, UserRole.SUPER_ADMIN),
    ),
    /already has an active approval delegation/,
  );
});

test('revocation preserves the delegation record and its history', async () => {
  const revoked = await revokeTaskApprovalDelegation(
    revokeInput(superAdminId, UserRole.SUPER_ADMIN),
  );

  assert.ok(revoked.revokedAt);
  assert.equal(
    revoked.revokedBy?.toString(),
    superAdminId.toString(),
  );
  assert.equal(
    revoked.revocationReason,
    'Approval responsibility changed.',
  );

  const stored = await TaskApprovalDelegation.findById(revoked._id);

  assert.ok(stored);
  assert.ok(stored.revokedAt);
});

test('a revoked delegation can be granted again without deleting history', async () => {
  const newDelegation = await grantTaskApprovalDelegation(
    grantInput(superAdminId, UserRole.SUPER_ADMIN),
  );

  assert.ok(newDelegation._id);

  const records = await TaskApprovalDelegation.find({
    projectId,
    delegatedUserId: resourceManagerId,
  });

  assert.equal(records.length, 2);
  assert.equal(
    records.filter((record) => record.revokedAt === null).length,
    1,
  );
});

test('grant is rolled back when audit-log creation fails', async () => {
  const anotherResourceManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'rollback-grant',
  );

  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error('Forced audit-log failure for grant test.');
    }) as typeof ActivityLog.create;

    await assert.rejects(
      grantTaskApprovalDelegation(
        grantInput(
          superAdminId,
          UserRole.SUPER_ADMIN,
          anotherResourceManager._id,
        ),
      ),
      /Forced audit-log failure/,
    );
  } finally {
    ActivityLog.create = originalCreate;
  }

  const stored = await TaskApprovalDelegation.findOne({
    projectId,
    delegatedUserId: anotherResourceManager._id,
  });

  assert.equal(stored, null);
});

test('revocation is rolled back when audit-log creation fails', async () => {
  const anotherResourceManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'rollback-revoke',
  );

  const delegation = await grantTaskApprovalDelegation(
    grantInput(
      superAdminId,
      UserRole.SUPER_ADMIN,
      anotherResourceManager._id,
    ),
  );

  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error('Forced audit-log failure for revoke test.');
    }) as typeof ActivityLog.create;

    await assert.rejects(
      revokeTaskApprovalDelegation(
        revokeInput(
          superAdminId,
          UserRole.SUPER_ADMIN,
          anotherResourceManager._id,
        ),
      ),
      /Forced audit-log failure/,
    );
  } finally {
    ActivityLog.create = originalCreate;
  }

  const stored = await TaskApprovalDelegation.findById(
    delegation._id,
  );

  assert.ok(stored);
  assert.equal(stored.revokedAt, null);
});

test('grant creates an audit log', async () => {
  const anotherResourceManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'audit-check',
  );

  const delegation = await grantTaskApprovalDelegation(
    grantInput(
      superAdminId,
      UserRole.SUPER_ADMIN,
      anotherResourceManager._id,
    ),
  );

  const log = await ActivityLog.findOne({
    action: ActivityAction.TASK_APPROVAL_DELEGATION_GRANTED,
    resourceId: projectId,
    targetUserId: anotherResourceManager._id,
  });

  assert.ok(log);
  assert.equal(
    log.metadata?.delegationId,
    delegation._id.toString(),
  );
});
