import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import User from '../../../src/modules/users/models/user.model.js';

import Department, {
  DepartmentStatus,
} from '../../../src/modules/departments/models/department.model.js';

import {
  AccountStatus,
  EmploymentStatus,
  ManagerScope,
  UserRole,
} from '../../../src/modules/users/models/user.model.js';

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

  adminId = admin._id;
  resourceManagerId = resourceManager._id;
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

test('appoints an eligible ADMIN as department HOD', async () => {
  const department = await appointDepartmentHead(
    departmentId.toString(),
    adminId.toString(),
  );

  assert.equal(
    department.headOfDepartmentId?.toString(),
    adminId.toString(),
  );
});

test('rejects appointment when the department already has an HOD', async () => {
  await assert.rejects(
    appointDepartmentHead(
      departmentId.toString(),
      resourceManagerId.toString(),
    ),
    /already has a Head of Department/,
  );
});

test('appoints an eligible RESOURCE_MANAGER as department HOD', async () => {
  const department = await appointDepartmentHead(
    secondDepartmentId.toString(),
    resourceManagerId.toString(),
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
    ),
    /Department not found or is inactive/,
  );
});

test('removes an existing department HOD', async () => {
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
  );

  assert.equal(updatedDepartment.headOfDepartmentId, null);
});

test('rejects removal when the department has no HOD', async () => {
  const department = await Department.create({
    name: 'Test Research',
    code: 'TEST-RES',
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: null,
  });

  await assert.rejects(
    removeDepartmentHead(department._id.toString()),
    /does not currently have a Head of Department/,
  );
});

test('rejects invalid department and user IDs', async () => {
  await assert.rejects(
    appointDepartmentHead('invalid-id', adminId.toString()),
    /Invalid department or user ID/,
  );

  await assert.rejects(
    appointDepartmentHead(departmentId.toString(), 'invalid-id'),
    /Invalid department or user ID/,
  );

  await assert.rejects(
    removeDepartmentHead('invalid-id'),
    /Invalid department ID/,
  );
});