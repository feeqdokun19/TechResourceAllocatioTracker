import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  ManagerScope,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import Department, {
  DepartmentStatus,
} from '../../src/modules/departments/models/department.model.js';

import Project from '../../src/modules/projects/models/project.model.js';

import ActivityLog, {
  ActivityAction,
} from '../../src/modules/audit/models/activity-log.model.js';

import { createProject } from '../../src/modules/projects/services/project.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let creatorId: mongoose.Types.ObjectId;
let departmentId: mongoose.Types.ObjectId;
let ownerId: mongoose.Types.ObjectId;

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

  const creator = await User.create({
    firstName: 'Audit',
    lastName: 'Creator',
    email: 'project-audit-creator@example.test',
    passwordHash: 'test-password-hash',
    employeeId: 'AUDIT-CREATOR',
    role: UserRole.SUPER_ADMIN,
    designation: 'System Administrator',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  const owner = await User.create({
    firstName: 'Central',
    lastName: 'Manager',
    email: 'project-audit-owner@example.test',
    passwordHash: 'test-password-hash',
    employeeId: 'AUDIT-OWNER',
    role: UserRole.RESOURCE_MANAGER,
    designation: 'Central Resource Manager',
    managerScope: ManagerScope.CENTRAL,
    departmentId: null,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  const department = await Department.create({
    name: 'Audit Test Department',
    code: 'AUDIT-DEPT',
    status: DepartmentStatus.ACTIVE,
  });

  creatorId = creator._id;
  ownerId = owner._id;
  departmentId = department._id;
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

const projectInput = (code: string) => ({
  name: `Audit Test Project ${code}`,
  code,
  description: 'Project creation audit integration test.',
  departmentId: departmentId.toString(),
  ownerId: ownerId.toString(),
  startDate: new Date('2026-01-01'),
  targetEndDate: new Date('2027-01-01'),
});

test('project creation persists a PROJECT_CREATED audit event with correct metadata', async () => {
  const project = await createProject(
    projectInput('AUDIT-SUCCESS'),
    creatorId.toString(),
    UserRole.SUPER_ADMIN,
  );

  const logs = await ActivityLog.find({
    action: ActivityAction.PROJECT_CREATED,
    resourceId: project._id,
  });

  assert.equal(logs.length, 1);

  const log = logs[0];

  assert.ok(log);
  assert.equal(log.actorId.toString(), creatorId.toString());
  assert.equal(log.resourceType, 'PROJECT');
  assert.equal(log.resourceId.toString(), project._id.toString());
  assert.equal(log.description, `Created project "${project.name}".`);
  assert.equal(log.metadata['projectCode'], project.code);
  assert.equal(
    log.metadata['departmentId'],
    departmentId.toString(),
  );
  assert.equal(log.metadata['ownerId'], ownerId.toString());
});

test('project creation rolls back when audit-log creation fails', async () => {
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error('Forced project audit-log failure.');
    }) as typeof ActivityLog.create;

    await assert.rejects(
      createProject(
        projectInput('AUDIT-ROLLBACK'),
        creatorId.toString(),
        UserRole.SUPER_ADMIN,
      ),
      /Forced project audit-log failure/,
    );

    const project = await Project.findOne({
      code: 'AUDIT-ROLLBACK',
    });

    assert.equal(
      project,
      null,
      'Project must not persist when its audit event fails.',
    );

    const log = await ActivityLog.findOne({
      action: ActivityAction.PROJECT_CREATED,
      'metadata.projectCode': 'AUDIT-ROLLBACK',
    });

    assert.equal(log, null);
  } finally {
    ActivityLog.create = originalCreate;
  }
});
