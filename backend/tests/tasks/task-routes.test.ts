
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

import { generateAccessToken } from '../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let adminToken: string;

const validId = () => new mongoose.Types.ObjectId().toString();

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

  const uniqueId = new mongoose.Types.ObjectId().toString();

  const admin = await User.create({
    firstName: 'Task',
    lastName: 'Route Test',
    email: `${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `TRAT-${uniqueId}`,
    role: UserRole.ADMIN,
    designation: 'Task Route Test Admin',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId: null,
  });

  adminToken = generateAccessToken(admin._id.toString());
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

const authenticated = (method: 'post' | 'delete' | 'patch', path: string) => {
  return request(app)[method](path)
    .set('Authorization', `Bearer ${adminToken}`);
};

test('rejects unauthenticated task API requests', async () => {
  const responses = await Promise.all([
    request(app).post('/api/v1/tasks').send({}),
    request(app).post(`/api/v1/tasks/${validId()}/assignments`).send({}),
    request(app).delete(`/api/v1/tasks/assignments/${validId()}`).send({}),
    request(app).patch(`/api/v1/tasks/assignments/${validId()}/status`).send({}),
    request(app).post(`/api/v1/tasks/assignments/${validId()}/submissions`).send({}),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 401);
  }
});

test('rejects task assignment requests with an invalid task URL ID', async () => {
  const response = await authenticated(
    'post',
    '/api/v1/tasks/not-an-object-id/assignments',
  ).send({
    developerId: validId(),
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects unassignment requests with an invalid assignment URL ID', async () => {
  const response = await authenticated(
    'delete',
    '/api/v1/tasks/assignments/not-an-object-id',
  ).send({
    reason: 'Testing invalid URL ID',
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects status requests with an invalid assignment URL ID', async () => {
  const response = await authenticated(
    'patch',
    '/api/v1/tasks/assignments/not-an-object-id/status',
  ).send({
    status: 'IN_PROGRESS',
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects submission requests with an invalid assignment URL ID', async () => {
  const response = await authenticated(
    'post',
    '/api/v1/tasks/assignments/not-an-object-id/submissions',
  ).send({
    completionNote: 'Completed work',
    evidenceLinks: ['https://example.com/evidence'],
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects invalid task creation request bodies', async () => {
  const response = await authenticated(
    'post',
    '/api/v1/tasks',
  ).send({
    projectId: validId(),
    title: 'X',
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects invalid developer assignment request bodies', async () => {
  const response = await authenticated(
    'post',
    `/api/v1/tasks/${validId()}/assignments`,
  ).send({
    developerId: 'invalid-id',
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects invalid unassignment request bodies', async () => {
  const response = await authenticated(
    'delete',
    `/api/v1/tasks/assignments/${validId()}`,
  ).send({
    reason: '   ',
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects invalid assignment status request bodies', async () => {
  const response = await authenticated(
    'patch',
    `/api/v1/tasks/assignments/${validId()}/status`,
  ).send({
    status: 'ASSIGNED',
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects invalid task submission request bodies', async () => {
  const response = await authenticated(
    'post',
    `/api/v1/tasks/assignments/${validId()}/submissions`,
  ).send({
    completionNote: ' ',
    evidenceLinks: [],
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects task IDs duplicated in assignment request bodies', async () => {
  const response = await authenticated(
    'post',
    `/api/v1/tasks/${validId()}/assignments`,
  ).send({
    taskId: validId(),
    developerId: validId(),
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects assignment IDs duplicated in unassignment request bodies', async () => {
  const response = await authenticated(
    'delete',
    `/api/v1/tasks/assignments/${validId()}`,
  ).send({
    assignmentId: validId(),
    reason: 'Testing strict validation',
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects assignment IDs duplicated in status request bodies', async () => {
  const response = await authenticated(
    'patch',
    `/api/v1/tasks/assignments/${validId()}/status`,
  ).send({
    assignmentId: validId(),
    status: 'IN_PROGRESS',
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects assignment IDs duplicated in submission request bodies', async () => {
  const response = await authenticated(
    'post',
    `/api/v1/tasks/assignments/${validId()}/submissions`,
  ).send({
    assignmentId: validId(),
    completionNote: 'Completed work',
    evidenceLinks: ['https://example.com/evidence'],
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});
