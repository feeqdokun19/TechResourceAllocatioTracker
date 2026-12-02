import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import TaskAssignmentStatusHistory from '../../src/modules/tasks/models/task-assignment-status-history.model.js';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import Project, {
  ProjectPriority,
  ProjectStatus,
} from '../../src/modules/projects/models/project.model.js';

import Task from '../../src/modules/tasks/models/task.model.js';

import TaskAssignment from '../../src/modules/tasks/models/task-assignment.model.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let developerId: mongoose.Types.ObjectId;
let taskId: mongoose.Types.ObjectId;
let assignedById: mongoose.Types.ObjectId;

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

  const admin = await User.create({
    firstName: 'Assignment',
    lastName: 'Admin',
    email: 'assignment-admin@example.test',
    passwordHash: 'test-password-hash',
    employeeId: 'ASSIGNMENT-ADMIN',
    role: UserRole.SUPER_ADMIN,
    designation: 'Test Administrator',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  const developer = await User.create({
    firstName: 'Assignment',
    lastName: 'Developer',
    email: 'assignment-developer@example.test',
    passwordHash: 'test-password-hash',
    employeeId: 'ASSIGNMENT-DEV',
    role: UserRole.DEVELOPER,
    designation: 'Software Developer',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  const project = await Project.create({
    name: 'Assignment Index Test Project',
    code: 'ASSIGNMENT-INDEX',
    description: 'Assignment index integration test.',
    departmentId: new mongoose.Types.ObjectId(),
    ownerId: admin._id,
    createdBy: admin._id,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
    status: ProjectStatus.ACTIVE,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: [],
  });

  const task = await Task.create({
    projectId: project._id,
    title: 'Assignment index test task',
    description: 'Testing active assignment uniqueness.',
    createdBy: admin._id,
  });

  developerId = developer._id;
  assignedById = admin._id;
  taskId = task._id;

  await TaskAssignment.init();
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

test('prevents duplicate active assignments for the same task and developer', async () => {
  await TaskAssignment.create({
    taskId,
    userId: developerId,
    assignedBy: assignedById,
  });

  await assert.rejects(
    TaskAssignment.create({
      taskId,
      userId: developerId,
      assignedBy: assignedById,
    }),
    (error: unknown) =>
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000,
  );
});

test('treats a missing unassignedAt field as an active assignment', async () => {
  await TaskAssignment.collection.deleteMany({});

  await TaskAssignment.collection.insertOne({
    taskId,
    userId: developerId,
    assignedBy: assignedById,
    status: 'ASSIGNED',
    actualHours: 0,
    assignedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  await assert.rejects(
    TaskAssignment.create({
      taskId,
      userId: developerId,
      assignedBy: assignedById,
    }),
    (error: unknown) =>
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000,
  );
});

test('allows reassignment after unassignment while preserving history', async () => {
  await TaskAssignment.collection.deleteMany({});

  const previousAssignment = await TaskAssignment.create({
    taskId,
    userId: developerId,
    assignedBy: assignedById,
  });

  previousAssignment.unassignedAt = new Date();
  previousAssignment.unassignedBy = assignedById;
  previousAssignment.unassignmentReason = 'Assignment completed and closed';

  await previousAssignment.save();

  const newAssignment = await TaskAssignment.create({
    taskId,
    userId: developerId,
    assignedBy: assignedById,
  });

  assert.ok(newAssignment._id);

  const assignmentHistory = await TaskAssignment.find({
    taskId,
    userId: developerId,
  }).sort({ createdAt: 1 });

  assert.equal(assignmentHistory.length, 2);
  assert.ok(assignmentHistory[0]?.unassignedAt);
  assert.equal(assignmentHistory[1]?.unassignedAt, null);
});

test('records assignment status transitions with actor, reason, and timestamp', async () => {

    await TaskAssignment.collection.deleteMany({});
  const assignment = await TaskAssignment.create({
    taskId,
    userId: developerId,
    assignedBy: assignedById,
    status: 'ASSIGNED',
  });

  const changedAt = new Date();

  const history = await TaskAssignmentStatusHistory.create({
    assignmentId: assignment._id,
    previousStatus: 'ASSIGNED',
    newStatus: 'IN_PROGRESS',
    changedBy: developerId,
    reason: 'Developer started working on the task.',
    changedAt,
  });

  assert.equal(
    history.assignmentId.toString(),
    assignment._id.toString(),
  );

  assert.equal(history.previousStatus, 'ASSIGNED');
  assert.equal(history.newStatus, 'IN_PROGRESS');

  assert.equal(
    history.changedBy.toString(),
    developerId.toString(),
  );

  assert.equal(
    history.reason,
    'Developer started working on the task.',
  );

  assert.equal(
    history.changedAt.getTime(),
    changedAt.getTime(),
  );
});
