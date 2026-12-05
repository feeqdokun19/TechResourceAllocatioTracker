
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../../src/modules/users/models/user.model.js';

import Department, {
  DepartmentStatus,
} from '../../../src/modules/departments/models/department.model.js';

import ActivityLog, {
  ActivityAction,
} from '../../../src/modules/audit/models/activity-log.model.js';

import {
  createDepartment,
  updateDepartment,
} from '../../../src/modules/departments/services/department.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let actorId: mongoose.Types.ObjectId;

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

  const actor = await User.create({
    firstName: 'Department',
    lastName: 'Auditor',
    email: 'department-audit-actor@example.test',
    passwordHash: 'test-password-hash',
    employeeId: 'DEPT-AUDIT-ACTOR',
    role: UserRole.SUPER_ADMIN,
    designation: 'System Administrator',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  actorId = actor._id;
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

test('department creation persists a DEPARTMENT_CREATED audit event', async () => {
  const department = await createDepartment(
    {
      name: 'Audit Creation Department',
      code: 'AUDIT-CREATE',
      description: 'Department creation audit test.',
    },
    actorId.toString(),
  );

  const log = await ActivityLog.findOne({
    action: ActivityAction.DEPARTMENT_CREATED,
    resourceId: department._id,
  });

  assert.ok(log);
  assert.equal(log.actorId.toString(), actorId.toString());
  assert.equal(log.resourceType, 'DEPARTMENT');
  assert.equal(log.resourceId.toString(), department._id.toString());
  assert.equal(
    log.description,
    `Created department "${department.name}".`,
  );
  assert.equal(log.metadata['departmentCode'], department.code);
});

test('department update persists a DEPARTMENT_UPDATED audit event', async () => {
  const department = await Department.create({
    name: 'Department Before Update',
    code: 'AUDIT-UPDATE',
    description: 'Original description.',
    status: DepartmentStatus.ACTIVE,
  });

  const updatedDepartment = await updateDepartment(
    department._id.toString(),
    {
      name: 'Department After Update',
      description: 'Updated description.',
    },
    actorId.toString(),
  );

  assert.equal(
    updatedDepartment.name,
    'Department After Update',
  );

  const log = await ActivityLog.findOne({
    action: ActivityAction.DEPARTMENT_UPDATED,
    resourceId: department._id,
  });

  assert.ok(log);
  assert.equal(log.actorId.toString(), actorId.toString());
  assert.equal(log.resourceType, 'DEPARTMENT');
  assert.equal(log.resourceId.toString(), department._id.toString());
  assert.equal(
    log.description,
    `Updated department "${updatedDepartment.name}".`,
  );
  assert.deepEqual(
    log.metadata['changedFields'],
    ['name', 'description'],
  );
});

test('department creation rolls back when audit-log creation fails', async () => {
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error('Forced department creation audit failure.');
    }) as typeof ActivityLog.create;

    await assert.rejects(
      createDepartment(
        {
          name: 'Department Rollback',
          code: 'AUDIT-ROLLBACK',
        },
        actorId.toString(),
      ),
      /Forced department creation audit failure/,
    );

    const department = await Department.findOne({
      code: 'AUDIT-ROLLBACK',
    });

    assert.equal(
      department,
      null,
      'Department must not persist when its audit event fails.',
    );

    const log = await ActivityLog.findOne({
      action: ActivityAction.DEPARTMENT_CREATED,
      'metadata.departmentCode': 'AUDIT-ROLLBACK',
    });

    assert.equal(log, null);
  } finally {
    ActivityLog.create = originalCreate;
  }
});

test('department update rolls back when audit-log creation fails', async () => {
  const department = await Department.create({
    name: 'Department Before Failed Update',
    code: 'AUD-UPD-FAIL',
    description: 'Original description.',
    status: DepartmentStatus.ACTIVE,
  });

  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error('Forced department update audit failure.');
    }) as typeof ActivityLog.create;

    await assert.rejects(
      updateDepartment(
        department._id.toString(),
        {
          name: 'Department Must Not Be Saved',
        },
        actorId.toString(),
      ),
      /Forced department update audit failure/,
    );

    const unchangedDepartment = await Department.findById(
      department._id,
    );

    assert.ok(unchangedDepartment);
    assert.equal(
      unchangedDepartment.name,
      'Department Before Failed Update',
      'Department changes must roll back when audit logging fails.',
    );

    const log = await ActivityLog.findOne({
      action: ActivityAction.DEPARTMENT_UPDATED,
      resourceId: department._id,
    });

    assert.equal(log, null);
  } finally {
    ActivityLog.create = originalCreate;
  }
});
