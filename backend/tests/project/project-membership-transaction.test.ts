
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

import ActivityLog from '../../src/modules/audit/models/activity-log.model.js';

import {
  addProjectMember,
  removeProjectMember,
} from '../../src/modules/projects/services/project.service.js';

import Task from '../../src/modules/tasks/models/task.model.js';

import TaskAssignment, {
  TaskAssignmentStatus,
} from '../../src/modules/tasks/models/task-assignment.model.js';

import ResourceAllocation, {
  ResourceAllocationStatus,
} from '../../src/modules/resources/models/resource-allocation.model.js';

const TEST_DATABASE = 'tech_resource_tracker_test';

const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let actorId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let projectId: mongoose.Types.ObjectId;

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

  const actor = await User.create({
    firstName: 'Test',
    lastName: 'Administrator',
    email: 'transaction.admin@example.test',
    passwordHash: 'test-password-hash',
    employeeId: 'TRAT-TEST-ADMIN',
    role: UserRole.SUPER_ADMIN,
    designation: 'Test Administrator',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  const developer = await User.create({
    firstName: 'Test',
    lastName: 'Developer',
    email: 'transaction.developer@example.test',
    passwordHash: 'test-password-hash',
    employeeId: 'TRAT-TEST-DEV',
    role: UserRole.DEVELOPER,
    designation: 'Software Developer',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  const project = await Project.create({
    name: 'Transaction Test Project',
    code: 'TRAT-TX-TEST',
    description: 'Project for transaction rollback tests.',
    departmentId: new mongoose.Types.ObjectId(),
    ownerId: actor._id,
    createdBy: actor._id,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
    status: ProjectStatus.PLANNING,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: [],
  });

  actorId = actor._id;
  developerId = developer._id;
  projectId = project._id;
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

test('membership changes roll back when audit-log creation fails', async () => {
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error('Forced audit-log failure for transaction test.');
    }) as typeof ActivityLog.create;

    await assert.rejects(
      addProjectMember(
        projectId.toString(),
        { userId: developerId.toString() },
        actorId.toString(),
        UserRole.SUPER_ADMIN,
      ),
      /Forced audit-log failure/,
    );

    const projectAfterFailedAdd = await Project.findById(projectId);

    assert.ok(projectAfterFailedAdd);

    assert.equal(
      projectAfterFailedAdd.projectMembers.length,
      0,
      'Failed addition must not persist project membership.',
    );

    projectAfterFailedAdd.projectMembers.push({
      userId: developerId,
      addedBy: actorId,
      addedAt: new Date(),
    });

    await projectAfterFailedAdd.save();

    await assert.rejects(
      removeProjectMember(
        projectId.toString(),
        developerId.toString(),
        actorId.toString(),
        UserRole.SUPER_ADMIN,
      ),
      /Forced audit-log failure/,
    );

    const projectAfterFailedRemoval = await Project.findById(projectId);

    assert.ok(projectAfterFailedRemoval);

    assert.equal(
      projectAfterFailedRemoval.projectMembers.length,
      1,
      'Failed removal must preserve existing project membership.',
    );

    assert.equal(
      projectAfterFailedRemoval.projectMembers[0]?.userId.toString(),
      developerId.toString(),
      'The original developer must remain a project member.',
    );
  } finally {
    ActivityLog.create = originalCreate;
  }
});

test('removing a non-member developer does not remove another project member', async () => {
  const anotherDeveloper = await User.create({
    firstName: 'Another',
    lastName: 'Developer',
    email: 'another.developer@example.test',
    passwordHash: 'test-password-hash',
    employeeId: 'TRAT-TEST-DEV-2',
    role: UserRole.DEVELOPER,
    designation: 'Software Developer',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  const project = await Project.findById(projectId);

  assert.ok(project);

  project.projectMembers.splice(0, project.projectMembers.length);

  project.projectMembers.push({
    userId: developerId,
    addedBy: actorId,
    addedAt: new Date(),
  });

  await project.save();

  await assert.rejects(
    removeProjectMember(
      projectId.toString(),
      anotherDeveloper._id.toString(),
      actorId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /Developer is not a member of this project/,
  );

  const projectAfterRemovalAttempt = await Project.findById(projectId);

  assert.ok(projectAfterRemovalAttempt);

  assert.equal(
    projectAfterRemovalAttempt.projectMembers.length,
    1,
    'The existing project member must not be removed.',
  );

  assert.equal(
    projectAfterRemovalAttempt.projectMembers[0]?.userId.toString(),
    developerId.toString(),
    'The original developer must remain a project member.',
  );
});

test('prevents removing a developer with unresolved active task assignments', async () => {
  await TaskAssignment.deleteMany({});
  await Task.deleteMany({});

  const task = await Task.create({
    projectId,
    title: 'Unresolved assignment test task',
    description: 'Testing project membership protection.',
    createdBy: actorId,
  });

  await TaskAssignment.create({
    taskId: task._id,
    userId: developerId,
    assignedBy: actorId,
    status: TaskAssignmentStatus.IN_PROGRESS,
  });

  await assert.rejects(
    removeProjectMember(
      projectId.toString(),
      developerId.toString(),
      actorId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /cannot be removed while they have unresolved task assignments/i,
  );

  const projectAfterRemovalAttempt = await Project.findById(projectId);

  assert.ok(projectAfterRemovalAttempt);

  assert.equal(
    projectAfterRemovalAttempt.projectMembers.length,
    1,
    'Developer membership must remain unchanged.',
  );

  const assignment = await TaskAssignment.findOne({
    taskId: task._id,
    userId: developerId,
  });

  assert.ok(assignment);
  assert.equal(assignment.unassignedAt, null);
  assert.equal(assignment.status, TaskAssignmentStatus.IN_PROGRESS);
});

test('allows removing a developer with completed assignments while preserving assignment history', async () => {
  await TaskAssignment.deleteMany({});
  await Task.deleteMany({});

  const task = await Task.create({
    projectId,
    title: 'Completed assignment test task',
    description: 'Testing completed assignment history.',
    createdBy: actorId,
  });

  const assignment = await TaskAssignment.create({
    taskId: task._id,
    userId: developerId,
    assignedBy: actorId,
    status: TaskAssignmentStatus.COMPLETED,
    completedAt: new Date(),
  });

  const updatedProject = await removeProjectMember(
    projectId.toString(),
    developerId.toString(),
    actorId.toString(),
    UserRole.SUPER_ADMIN,
  );

  assert.equal(
    updatedProject.projectMembers.length,
    0,
    'Developer should be removed from project membership.',
  );

  const preservedAssignment = await TaskAssignment.findById(
    assignment._id,
  );

  assert.ok(
    preservedAssignment,
    'Completed assignment history must be preserved.',
  );

  assert.equal(
    preservedAssignment.status,
    TaskAssignmentStatus.COMPLETED,
  );

  assert.equal(
    preservedAssignment.unassignedAt,
    null,
    'Completed assignment history must not be altered.',
  );
});


test('prevents removing a developer with an active resource allocation', async () => {
  await TaskAssignment.deleteMany({});
  await Task.deleteMany({});
  await ResourceAllocation.deleteMany({});

  const project = await Project.findById(projectId);
  assert.ok(project);

  project.projectMembers.splice(0, project.projectMembers.length);
  project.projectMembers.push({
    userId: developerId,
    addedBy: actorId,
    addedAt: new Date(),
  });
  await project.save();

  await ResourceAllocation.create({
    userId: developerId,
    projectId,
    allocatedHours: 20,
    startDate: new Date('2026-06-01'),
    endDate: new Date('2026-06-30'),
    status: ResourceAllocationStatus.ACTIVE,
    createdBy: actorId,
  });

  await assert.rejects(
    removeProjectMember(
      projectId.toString(),
      developerId.toString(),
      actorId.toString(),
      UserRole.SUPER_ADMIN,
    ),
    /cannot be removed while they have an active resource allocation/i,
  );

  const projectAfterRemovalAttempt = await Project.findById(projectId);
  assert.ok(projectAfterRemovalAttempt);

  assert.equal(projectAfterRemovalAttempt.projectMembers.length, 1);
  assert.equal(
    projectAfterRemovalAttempt.projectMembers[0]?.userId.toString(),
    developerId.toString(),
  );
});

test('allows removing a developer with a released resource allocation', async () => {
  await TaskAssignment.deleteMany({});
  await Task.deleteMany({});
  await ResourceAllocation.deleteMany({});

  const project = await Project.findById(projectId);
  assert.ok(project);

  project.projectMembers.splice(0, project.projectMembers.length);
  project.projectMembers.push({
    userId: developerId,
    addedBy: actorId,
    addedAt: new Date(),
  });
  await project.save();

  const allocation = await ResourceAllocation.create({
    userId: developerId,
    projectId,
    allocatedHours: 20,
    startDate: new Date('2026-06-01'),
    endDate: new Date('2026-06-30'),
    status: ResourceAllocationStatus.RELEASED,
    createdBy: actorId,
  });

  const updatedProject = await removeProjectMember(
    projectId.toString(),
    developerId.toString(),
    actorId.toString(),
    UserRole.SUPER_ADMIN,
  );

  assert.equal(updatedProject.projectMembers.length, 0);

  const preservedAllocation = await ResourceAllocation.findById(
    allocation._id,
  );

  assert.ok(preservedAllocation);
  assert.equal(
    preservedAllocation.status,
    ResourceAllocationStatus.RELEASED,
  );
});

test('allows removing a developer with a completed resource allocation', async () => {
  await TaskAssignment.deleteMany({});
  await Task.deleteMany({});
  await ResourceAllocation.deleteMany({});

  const project = await Project.findById(projectId);
  assert.ok(project);

  project.projectMembers.splice(0, project.projectMembers.length);
  project.projectMembers.push({
    userId: developerId,
    addedBy: actorId,
    addedAt: new Date(),
  });
  await project.save();

  const allocation = await ResourceAllocation.create({
    userId: developerId,
    projectId,
    allocatedHours: 20,
    startDate: new Date('2026-06-01'),
    endDate: new Date('2026-06-30'),
    status: ResourceAllocationStatus.COMPLETED,
    createdBy: actorId,
  });

  const updatedProject = await removeProjectMember(
    projectId.toString(),
    developerId.toString(),
    actorId.toString(),
    UserRole.SUPER_ADMIN,
  );

  assert.equal(updatedProject.projectMembers.length, 0);

  const preservedAllocation = await ResourceAllocation.findById(
    allocation._id,
  );

  assert.ok(preservedAllocation);
  assert.equal(
    preservedAllocation.status,
    ResourceAllocationStatus.COMPLETED,
  );
});
