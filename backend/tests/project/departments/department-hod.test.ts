
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  ManagerScope,
  UserRole,
} from '../../../src/modules/users/models/user.model.js';

import ActivityLog, {
  ActivityAction,
} from '../../../src/modules/audit/models/activity-log.model.js';

import Department, {
  DepartmentStatus,
} from '../../../src/modules/departments/models/department.model.js';

import {
  appointDepartmentHead,
  removeDepartmentHead,
} from '../../../src/modules/departments/services/department.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';

const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let departmentId: mongoose.Types.ObjectId;
let secondDepartmentId: mongoose.Types.ObjectId;

let adminId: mongoose.Types.ObjectId;
let resourceManagerId: mongoose.Types.ObjectId;
let auditActorId: mongoose.Types.ObjectId;

const createUser = async (
  overrides: Partial<{
    role: UserRole;
    accountStatus: AccountStatus;
    employmentStatus: EmploymentStatus;
    departmentId: mongoose.Types.ObjectId | null;
    managerScope: ManagerScope;
    employeeId: string;
    email: string;
  }> = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Test',
    lastName: 'Employee',
    email: overrides.email ?? `${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: overrides.employeeId ?? `TRAT-${uniqueId}`,
    role: overrides.role ?? UserRole.ADMIN,
    designation: 'Test Employee',
    accountStatus: overrides.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus:
      overrides.employmentStatus ?? EmploymentStatus.ACTIVE,
    departmentId:
      overrides.departmentId !== undefined
        ? overrides.departmentId
        : departmentId,
    managerScope: overrides.managerScope,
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

  const department = await Department.create({
    name: 'Test Engineering',
    code: 'TEST-ENG',
    description: 'Department for HOD tests.',
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: null,
  });

  const secondDepartment = await Department.create({
    name: 'Test Operations',
    code: 'TEST-OPS',
    description: 'Second department for HOD tests.',
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: null,
  });

  departmentId = department._id;
  secondDepartmentId = secondDepartment._id;

  const admin = await createUser();

  const resourceManager = await createUser({
    role: UserRole.RESOURCE_MANAGER,
    departmentId: secondDepartmentId,
  });

  const auditActor = await createUser({
    role: UserRole.SUPER_ADMIN,
    departmentId: null,
  });

  adminId = admin._id;
  resourceManagerId = resourceManager._id;
  auditActorId = auditActor._id;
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

test('appoints an eligible ADMIN as department HOD and records the audit event', async () => {
  const department = await appointDepartmentHead(
    departmentId.toString(),
    adminId.toString(),
    auditActorId.toString(),
  );

  assert.equal(
    department.headOfDepartmentId?.toString(),
    adminId.toString(),
  );

  const auditLog = await ActivityLog.findOne({
    actorId: auditActorId,
    action: ActivityAction.DEPARTMENT_HEAD_APPOINTED,
    resourceType: 'DEPARTMENT',
    resourceId: departmentId,
    targetUserId: adminId,
  }).lean();

  assert.ok(auditLog, 'HOD appointment audit log should exist.');
  assert.equal(auditLog.actorId.toString(), auditActorId.toString());
  assert.equal(auditLog.resourceId.toString(), departmentId.toString());
  assert.equal(auditLog.targetUserId?.toString(), adminId.toString());
});

test('rejects appointment when the department already has an HOD', async () => {
  await assert.rejects(
    appointDepartmentHead(
      departmentId.toString(),
      resourceManagerId.toString(),
      auditActorId.toString(),
    ),
    /already has a Head of Department/,
  );
});

test('appoints an eligible RESOURCE_MANAGER as department HOD', async () => {
  const department = await appointDepartmentHead(
    secondDepartmentId.toString(),
    resourceManagerId.toString(),
    auditActorId.toString(),
  );

  assert.equal(
    department.headOfDepartmentId?.toString(),
    resourceManagerId.toString(),
  );
});

test('rejects a user who is already HOD of another department', async () => {
  const targetDepartment = await Department.create({
    name: 'Test Security Target',
    code: 'TEST-SEC',
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: null,
  });

  const user = await createUser({
    departmentId: targetDepartment._id,
  });

  await Department.create({
    name: 'Test Security Existing',
    code: 'TEST-EXS',
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: user._id,
  });

  await assert.rejects(
    appointDepartmentHead(
      targetDepartment._id.toString(),
      user._id.toString(),
      auditActorId.toString(),
    ),
    /already the Head of another department/,
  );
});

test('rejects a user whose account is not ACTIVE', async () => {
  const department = await Department.create({
    name: 'Test Suspension',
    code: 'TEST-SUS',
    status: DepartmentStatus.ACTIVE,
  });

  const user = await createUser({
    accountStatus: AccountStatus.SUSPENDED,
    departmentId: department._id,
  });

  await assert.rejects(
    appointDepartmentHead(
      department._id.toString(),
      user._id.toString(),
      auditActorId.toString(),
    ),
    /HOD must be an active ADMIN or RESOURCE_MANAGER/,
  );
});

test('rejects a user whose account is PENDING', async () => {
  const department = await Department.create({
    name: 'Test Pending Account',
    code: 'TEST-PEND',
    status: DepartmentStatus.ACTIVE,
  });

  const user = await createUser({
    accountStatus: AccountStatus.PENDING,
    departmentId: department._id,
  });

  await assert.rejects(
    appointDepartmentHead(
      department._id.toString(),
      user._id.toString(),
      auditActorId.toString(),
    ),
    /HOD must be an active ADMIN or RESOURCE_MANAGER/,
  );
});

test('rejects a user whose account is DISABLED', async () => {
  const department = await Department.create({
    name: 'Test Disabled Account',
    code: 'TEST-DIS',
    status: DepartmentStatus.ACTIVE,
  });

  const user = await createUser({
    accountStatus: AccountStatus.DISABLED,
    departmentId: department._id,
  });

  await assert.rejects(
    appointDepartmentHead(
      department._id.toString(),
      user._id.toString(),
      auditActorId.toString(),
    ),
    /HOD must be an active ADMIN or RESOURCE_MANAGER/,
  );
});

test('rejects a user whose employment is not ACTIVE', async () => {
  const user = await createUser({
    employmentStatus: EmploymentStatus.INACTIVE,
  });

  const department = await Department.create({
    name: 'Test Support',
    code: 'TEST-SUP',
    status: DepartmentStatus.ACTIVE,
  });

  user.departmentId = department._id;
  await user.save();

  await assert.rejects(
    appointDepartmentHead(
      department._id.toString(),
      user._id.toString(),
      auditActorId.toString(),
    ),
    /HOD must be an active ADMIN or RESOURCE_MANAGER/,
  );
});

test('rejects a user whose employment is TERMINATED', async () => {
  const department = await Department.create({
    name: 'Test Terminated Employment',
    code: 'TEST-TERM',
    status: DepartmentStatus.ACTIVE,
  });

  const user = await createUser({
    employmentStatus: EmploymentStatus.TERMINATED,
    departmentId: department._id,
  });

  await assert.rejects(
    appointDepartmentHead(
      department._id.toString(),
      user._id.toString(),
      auditActorId.toString(),
    ),
    /HOD must be an active ADMIN or RESOURCE_MANAGER/,
  );
});

test('rejects a DEVELOPER as department HOD', async () => {
  const department = await Department.create({
    name: 'Test Infrastructure',
    code: 'TEST-INF',
    status: DepartmentStatus.ACTIVE,
  });

  const user = await createUser({
    role: UserRole.DEVELOPER,
    departmentId: department._id,
  });

  await assert.rejects(
    appointDepartmentHead(
      department._id.toString(),
      user._id.toString(),
      auditActorId.toString(),
    ),
    /HOD must be an active ADMIN or RESOURCE_MANAGER/,
  );
});

test('rejects a CENTRAL RESOURCE_MANAGER as department HOD', async () => {
  const department = await Department.create({
    name: 'Test Central Manager',
    code: 'TEST-CEN',
    status: DepartmentStatus.ACTIVE,
  });

  const user = await createUser({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.CENTRAL,
    departmentId: null,
  });

  await assert.rejects(
    appointDepartmentHead(
      department._id.toString(),
      user._id.toString(),
      auditActorId.toString(),
    ),
    /HOD must be an active ADMIN or RESOURCE_MANAGER/,
  );
});

test('rejects a user belonging to a different department', async () => {
  const department = await Department.create({
    name: 'Test Applications',
    code: 'TEST-APP',
    status: DepartmentStatus.ACTIVE,
  });

  const otherDepartment = await Department.create({
    name: 'Test Networks',
    code: 'TEST-NET',
    status: DepartmentStatus.ACTIVE,
  });

  const user = await createUser({
    departmentId: otherDepartment._id,
  });

  await assert.rejects(
    appointDepartmentHead(
      department._id.toString(),
      user._id.toString(),
      auditActorId.toString(),
    ),
    /HOD must be an active ADMIN or RESOURCE_MANAGER/,
  );
});

test('rejects appointment to an inactive department', async () => {
  const department = await Department.create({
    name: 'Test Archive',
    code: 'TEST-ARC',
    status: DepartmentStatus.INACTIVE,
  });

  const user = await createUser({
    departmentId: department._id,
  });

  await assert.rejects(
    appointDepartmentHead(
      department._id.toString(),
      user._id.toString(),
      auditActorId.toString(),
    ),
    /Department not found or is inactive/,
  );
});

test('removes an existing department HOD and records the audit event', async () => {
  const department = await Department.create({
    name: 'Test Quality',
    code: 'TEST-QUA',
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: null,
  });

  const user = await createUser({
    departmentId: department._id,
  });

  department.headOfDepartmentId = user._id;
  await department.save();

  const updatedDepartment = await removeDepartmentHead(
    department._id.toString(),
    auditActorId.toString(),
  );

  assert.equal(updatedDepartment.headOfDepartmentId, null);

  const auditLog = await ActivityLog.findOne({
    actorId: auditActorId,
    action: ActivityAction.DEPARTMENT_HEAD_REMOVED,
    resourceType: 'DEPARTMENT',
    resourceId: department._id,
    targetUserId: user._id,
  }).lean();

  assert.ok(auditLog, 'HOD removal audit log should exist.');
  assert.equal(auditLog.actorId.toString(), auditActorId.toString());
  assert.equal(
    auditLog.resourceId.toString(),
    department._id.toString(),
  );
  assert.equal(auditLog.targetUserId?.toString(), user._id.toString());
});

test('rejects removal when the department has no HOD', async () => {
  const department = await Department.create({
    name: 'Test Research',
    code: 'TEST-RES',
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: null,
  });

  await assert.rejects(
    removeDepartmentHead(
      department._id.toString(),
      auditActorId.toString(),
    ),
    /does not currently have a Head of Department/,
  );
});

test('rejects invalid department and user IDs', async () => {
  await assert.rejects(
    appointDepartmentHead(
      'invalid-id',
      adminId.toString(),
      auditActorId.toString(),
    ),
    /Invalid department or user ID/,
  );

  await assert.rejects(
    appointDepartmentHead(
      departmentId.toString(),
      'invalid-id',
      auditActorId.toString(),
    ),
    /Invalid department or user ID/,
  );

  await assert.rejects(
    removeDepartmentHead(
      'invalid-id',
      auditActorId.toString(),
    ),
    /Invalid department ID/,
  );
});

test('HOD appointment rolls back when audit-log creation fails', async () => {
  const department = await Department.create({
    name: 'HOD Appointment Rollback',
    code: 'HOD-APP-FAIL',
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: null,
  });

  const user = await createUser({
    departmentId: department._id,
  });

  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error('Forced HOD appointment audit failure.');
    }) as typeof ActivityLog.create;

    await assert.rejects(
      appointDepartmentHead(
        department._id.toString(),
        user._id.toString(),
        auditActorId.toString(),
      ),
      /Forced HOD appointment audit failure/,
    );

    const unchangedDepartment = await Department.findById(
      department._id,
    );

    assert.ok(unchangedDepartment);
    assert.equal(
      unchangedDepartment.headOfDepartmentId,
      null,
      'HOD appointment must roll back when audit logging fails.',
    );

    const auditLog = await ActivityLog.findOne({
      action: ActivityAction.DEPARTMENT_HEAD_APPOINTED,
      resourceId: department._id,
    });

    assert.equal(auditLog, null);
  } finally {
    ActivityLog.create = originalCreate;
  }
});

test('HOD removal rolls back when audit-log creation fails', async () => {
  const formerHead = await createUser();

  const department = await Department.create({
    name: 'HOD Removal Rollback',
    code: 'HOD-REM-FAIL',
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: formerHead._id,
  });

  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error('Forced HOD removal audit failure.');
    }) as typeof ActivityLog.create;

    await assert.rejects(
      removeDepartmentHead(
        department._id.toString(),
        auditActorId.toString(),
      ),
      /Forced HOD removal audit failure/,
    );

    const unchangedDepartment = await Department.findById(
      department._id,
    );

    assert.ok(unchangedDepartment);
    assert.equal(
      unchangedDepartment.headOfDepartmentId?.toString(),
      formerHead._id.toString(),
      'HOD removal must roll back when audit logging fails.',
    );

    const auditLog = await ActivityLog.findOne({
      action: ActivityAction.DEPARTMENT_HEAD_REMOVED,
      resourceId: department._id,
    });

    assert.equal(auditLog, null);
  } finally {
    ActivityLog.create = originalCreate;
  }
});
