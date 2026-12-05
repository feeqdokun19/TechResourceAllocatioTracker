
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../../src/app.js';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import Project, {
  ProjectPriority,
  ProjectStatus,
} from '../../src/modules/projects/models/project.model.js';

import Task, {
  TaskStatus,
} from '../../src/modules/tasks/models/task.model.js';

import TaskAssignment, {
  TaskAssignmentStatus,
} from '../../src/modules/tasks/models/task-assignment.model.js';

import { generateAccessToken } from '../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let adminId: mongoose.Types.ObjectId;
let adminToken: string;
let resourceManagerToken: string;
let developerToken: string;

const createUser = async (
  role: UserRole,
  employeeId: string,
  accountStatus = AccountStatus.ACTIVE,
) => {
  return User.create({
    firstName: 'Task',
    lastName: 'Error Test',
    email: `${employeeId.toLowerCase()}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId,
    role,
    designation: 'Task Error Test',
    accountStatus,
    employmentStatus: EmploymentStatus.ACTIVE,
  });
};

const createProject = async (
  ownerId: mongoose.Types.ObjectId,
  code: string,
  developerId?: mongoose.Types.ObjectId,
) => {
  return Project.create({
    name: `Task Error Test ${code}`,
    code,
    departmentId: new mongoose.Types.ObjectId(),
    ownerId,
    createdBy: adminId,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
    status: ProjectStatus.PLANNING,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: developerId
      ? [{
          userId: developerId,
          addedBy: adminId,
          addedAt: new Date(),
        }]
      : [],
  });
};

const createTask = async (
  projectId: mongoose.Types.ObjectId,
  status = TaskStatus.TODO,
) => {
  return Task.create({
    projectId,
    title: `Error Mapping Task ${new mongoose.Types.ObjectId().toString().slice(-6)}`,
    createdBy: adminId,
    status,
  });
};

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

  const uniqueId = new mongoose.Types.ObjectId().toString();

  const admin = await createUser(
    UserRole.ADMIN,
    `ADMIN-${uniqueId}`,
  );

  const resourceManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    `MANAGER-${uniqueId}`,
  );

  const developer = await createUser(
    UserRole.DEVELOPER,
    `DEVELOPER-${uniqueId}`,
  );

  adminId = admin._id;

  adminToken = generateAccessToken(admin._id.toString());
  resourceManagerToken = generateAccessToken(
    resourceManager._id.toString(),
  );
  developerToken = generateAccessToken(developer._id.toString());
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

test('returns 403 when a Resource Manager creates a task for a project they do not own', async () => {
  const project = await createProject(
    adminId,
    `RM-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
  );

  const response = await request(app)
    .post('/api/v1/tasks')
    .set('Authorization', `Bearer ${resourceManagerToken}`)
    .send({
      projectId: project._id.toString(),
      title: 'Unauthorized project task',
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
  assert.match(response.body.message, /Resource Managers can only create tasks/);
});

test('returns 409 when an inactive developer is assigned to a task', async () => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  const inactiveDeveloper = await createUser(
    UserRole.DEVELOPER,
    `INACTIVE-${uniqueId}`,
    AccountStatus.SUSPENDED,
  );

  const project = await createProject(
    adminId,
    `INACTIVE-${uniqueId.slice(-8)}`,
    inactiveDeveloper._id,
  );

  const task = await createTask(project._id);

  const response = await request(app)
    .post(`/api/v1/tasks/${task._id}/assignments`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      developerId: inactiveDeveloper._id.toString(),
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.success, false);
  assert.match(response.body.message, /active account and active employment/);
});

test('returns 409 when a developer submits an assignment that is not IN_PROGRESS', async () => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  const developer = await User.findOne({
    role: UserRole.DEVELOPER,
    email: { $regex: /^developer-/i },
  });

  assert.ok(developer);

  const project = await createProject(
    adminId,
    `SUBMIT-${uniqueId.slice(-8)}`,
    developer._id,
  );

  const task = await createTask(project._id);

  const assignment = await TaskAssignment.create({
    taskId: task._id,
    userId: developer._id,
    assignedBy: adminId,
    status: TaskAssignmentStatus.ASSIGNED,
  });

  const response = await request(app)
    .post(`/api/v1/tasks/assignments/${assignment._id}/submissions`)
    .set('Authorization', `Bearer ${developerToken}`)
    .send({
      completionNote: 'Completed work',
      evidenceLinks: ['https://example.com/evidence'],
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.success, false);
  assert.match(response.body.message, /IN_PROGRESS status/);
});
