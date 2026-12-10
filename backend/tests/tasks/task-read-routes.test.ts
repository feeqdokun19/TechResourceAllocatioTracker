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
  TaskPriority,
  TaskStatus,
} from '../../src/modules/tasks/models/task.model.js';

import { generateAccessToken } from '../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let adminId: mongoose.Types.ObjectId;
let adminToken: string;
let developerToken: string;
let outsiderToken: string;

let visibleProjectId: mongoose.Types.ObjectId;
let hiddenProjectId: mongoose.Types.ObjectId;

let visibleTaskId: mongoose.Types.ObjectId;
let hiddenTaskId: mongoose.Types.ObjectId;

const uniqueSuffix = () =>
  new mongoose.Types.ObjectId().toString();

const createUser = async (
  role: UserRole,
  suffix: string,
) => {
  return User.create({
    firstName: 'Task',
    lastName: suffix,
    email: `${suffix.toLowerCase()}-${uniqueSuffix()}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `${suffix}-${uniqueSuffix()}`,
    role,
    designation: 'Task Read Route Test',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });
};

const createProject = async (
  code: string,
  developerId?: mongoose.Types.ObjectId,
) => {
  return Project.create({
    name: `Task Read Project ${code}`,
    code: `${code}-${uniqueSuffix().slice(-8)}`,
    description: 'Task read route integration test.',
    departmentId: new mongoose.Types.ObjectId(),
    ownerId: adminId,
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
  title: string,
  priority = TaskPriority.MEDIUM,
  status = TaskStatus.TODO,
) => {
  return Task.create({
    projectId,
    title,
    description: `${title} description`,
    createdBy: adminId,
    priority,
    status,
  });
};

const authenticatedGet = (token: string, path: string) =>
  request(app)
    .get(path)
    .set('Authorization', `Bearer ${token}`);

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

  const admin = await createUser(
    UserRole.ADMIN,
    'READ-ADMIN',
  );

  const developer = await createUser(
    UserRole.DEVELOPER,
    'READ-DEVELOPER',
  );

  const outsider = await createUser(
    UserRole.DEVELOPER,
    'READ-OUTSIDER',
  );

  adminId = admin._id;

  adminToken = generateAccessToken(admin._id.toString());
  developerToken = generateAccessToken(
    developer._id.toString(),
  );
  outsiderToken = generateAccessToken(
    outsider._id.toString(),
  );

  const visibleProject = await createProject(
    'READ-VISIBLE',
    developer._id,
  );

  const hiddenProject = await createProject(
    'READ-HIDDEN',
  );

  visibleProjectId = visibleProject._id;
  hiddenProjectId = hiddenProject._id;

  const visibleTask = await createTask(
    visibleProjectId,
    'Design the dashboard interface',
    TaskPriority.HIGH,
  );

  const secondVisibleTask = await createTask(
    visibleProjectId,
    'Design the responsive navigation',
    TaskPriority.MEDIUM,
  );

  await createTask(
    visibleProjectId,
    'Implement API integration',
    TaskPriority.LOW,
    TaskStatus.IN_PROGRESS,
  );

  const hiddenTask = await createTask(
    hiddenProjectId,
    'Hidden project confidential task',
  );

  visibleTaskId = visibleTask._id;
  hiddenTaskId = hiddenTask._id;

  assert.ok(secondVisibleTask._id);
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

test('rejects unauthenticated task read requests', async () => {
  const responses = await Promise.all([
    request(app).get('/api/v1/tasks'),
    request(app).get(`/api/v1/tasks/${visibleTaskId}`),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 401);
  }
});

test('rejects invalid task list query parameters', async () => {
  const invalidProject = await authenticatedGet(
    adminToken,
    '/api/v1/tasks?projectId=invalid-id',
  );

  const invalidPage = await authenticatedGet(
    adminToken,
    '/api/v1/tasks?page=0',
  );

  const invalidLimit = await authenticatedGet(
    adminToken,
    '/api/v1/tasks?limit=101',
  );

  assert.equal(invalidProject.status, 400);
  assert.equal(invalidPage.status, 400);
  assert.equal(invalidLimit.status, 400);
});

test('rejects an invalid task details URL ID', async () => {
  const response = await authenticatedGet(
    adminToken,
    '/api/v1/tasks/not-an-object-id',
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('lists tasks with search, status, priority and pagination filters', async () => {
  const response = await authenticatedGet(
    adminToken,
    '/api/v1/tasks?search=Design&status=TODO&priority=HIGH&page=1&limit=1',
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  assert.equal(response.body.data.tasks.length, 1);
  assert.equal(
    response.body.data.tasks[0]._id,
    visibleTaskId.toString(),
  );

  assert.deepEqual(response.body.data.pagination, {
    page: 1,
    limit: 1,
    total: 1,
    totalPages: 1,
  });
});

test('limits developer task lists to projects where they are members', async () => {
  const response = await authenticatedGet(
    developerToken,
    '/api/v1/tasks',
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const returnedProjectIds = response.body.data.tasks.map(
    (task: { projectId: string }) => task.projectId.toString(),
  );

  assert.ok(
    returnedProjectIds.every(
      (projectId: string) =>
        projectId === visibleProjectId.toString(),
    ),
  );

  assert.ok(
    response.body.data.tasks.some(
      (task: { _id: string }) =>
        task._id === visibleTaskId.toString(),
    ),
  );

  assert.ok(
    !returnedProjectIds.includes(hiddenProjectId.toString()),
  );
});

test('returns an empty task list when the user has no visible projects', async () => {
  const response = await authenticatedGet(
    outsiderToken,
    '/api/v1/tasks',
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.deepEqual(response.body.data.tasks, []);
  assert.equal(response.body.data.pagination.total, 0);
  assert.equal(response.body.data.pagination.totalPages, 0);
});

test('does not disclose tasks when a developer requests an inaccessible project', async () => {
  const response = await authenticatedGet(
    developerToken,
    `/api/v1/tasks?projectId=${hiddenProjectId}`,
  );

  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
});

test('returns task details with authorized project and creator information', async () => {
  const response = await authenticatedGet(
    developerToken,
    `/api/v1/tasks/${visibleTaskId}`,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const task = response.body.data.task;

  assert.equal(task._id, visibleTaskId.toString());
  assert.equal(task.project._id, visibleProjectId.toString());
  assert.equal(task.project.name, 'Task Read Project READ-VISIBLE');
  assert.equal(task.createdBy.firstName, 'Task');

  assert.ok(Array.isArray(task.assignments));
  assert.ok(Array.isArray(task.submissions));
  assert.ok(Array.isArray(task.statusHistory));
  assert.ok(Array.isArray(task.assignmentStatusHistory));
});

test('does not disclose task details from an inaccessible project', async () => {
  const response = await authenticatedGet(
    developerToken,
    `/api/v1/tasks/${hiddenTaskId}`,
  );

  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
});
