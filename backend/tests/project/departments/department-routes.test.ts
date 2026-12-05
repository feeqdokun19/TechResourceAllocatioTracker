
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../../../src/app.js';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../../src/modules/users/models/user.model.js';

import Department, {
  DepartmentStatus,
} from '../../../src/modules/departments/models/department.model.js';

import { generateAccessToken } from '../../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let departmentId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let superAdminId: mongoose.Types.ObjectId;
let hodCandidateId: mongoose.Types.ObjectId;

let adminToken: string;
let superAdminToken: string;

const createUser = async (
  role: UserRole,
  departmentId: mongoose.Types.ObjectId | null = null,
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Route',
    lastName: 'Test',
    email: `${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `TRAT-${uniqueId}`,
    role,
    designation: 'Route Test User',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId,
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
    'MongoDB replica set rs0 is required.',
  );

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  const department = await Department.create({
    name: 'Route Test Department',
    code: 'ROUTE-TEST',
    description: 'Department for route authorization tests.',
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: null,
  });

  departmentId = department._id;

  const admin = await createUser(
    UserRole.ADMIN,
    departmentId,
  );

  const superAdmin = await createUser(
    UserRole.SUPER_ADMIN,
  );

  const hodCandidate = await createUser(
    UserRole.ADMIN,
    departmentId,
  );

  adminId = admin._id;
  superAdminId = superAdmin._id;
  hodCandidateId = hodCandidate._id;

  adminToken = generateAccessToken(adminId.toString());
  superAdminToken = generateAccessToken(superAdminId.toString());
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

test('rejects unauthenticated HOD appointment requests', async () => {
  const response = await request(app)
    .put(`/api/v1/departments/${departmentId}/head`)
    .send({ userId: hodCandidateId.toString() });

  assert.equal(response.status, 401);
});

test('rejects unauthenticated HOD removal requests', async () => {
  const response = await request(app)
    .delete(`/api/v1/departments/${departmentId}/head`);

  assert.equal(response.status, 401);
});

test('prevents ADMIN from appointing a department HOD', async () => {
  const response = await request(app)
    .put(`/api/v1/departments/${departmentId}/head`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ userId: hodCandidateId.toString() });

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);

  const department = await Department.findById(departmentId);

  assert.equal(department?.headOfDepartmentId, null);
});

test('prevents ADMIN from removing a department HOD', async () => {
  const department = await Department.findById(departmentId);

  assert.ok(department);

  department.headOfDepartmentId = hodCandidateId;
  await department.save();

  const response = await request(app)
    .delete(`/api/v1/departments/${departmentId}/head`)
    .set('Authorization', `Bearer ${adminToken}`);

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);

  const unchangedDepartment = await Department.findById(departmentId);

  assert.equal(
    unchangedDepartment?.headOfDepartmentId?.toString(),
    hodCandidateId.toString(),
  );

  department.headOfDepartmentId = null;
  await department.save();
});

test('allows SUPER_ADMIN to appoint a department HOD', async () => {
  const response = await request(app)
    .put(`/api/v1/departments/${departmentId}/head`)
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({ userId: hodCandidateId.toString() });

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const department = await Department.findById(departmentId);

  assert.equal(
    department?.headOfDepartmentId?.toString(),
    hodCandidateId.toString(),
  );
});

test('allows SUPER_ADMIN to remove a department HOD', async () => {
  const response = await request(app)
    .delete(`/api/v1/departments/${departmentId}/head`)
    .set('Authorization', `Bearer ${superAdminToken}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const department = await Department.findById(departmentId);

  assert.equal(department?.headOfDepartmentId, null);
});

test('rejects HOD appointment with an invalid user ID', async () => {
  const response = await request(app)
    .put(`/api/v1/departments/${departmentId}/head`)
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({ userId: 'invalid-id' });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);

  const department = await Department.findById(departmentId);

  assert.equal(department?.headOfDepartmentId, null);
});

test('rejects HOD appointment with unexpected request properties', async () => {
  const response = await request(app)
    .put(`/api/v1/departments/${departmentId}/head`)
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({
      userId: hodCandidateId.toString(),
      role: 'SUPER_ADMIN',
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);

  const department = await Department.findById(departmentId);

  assert.equal(department?.headOfDepartmentId, null);
});

test('rejects HOD appointment with a missing user ID', async () => {
  const response = await request(app)
    .put(`/api/v1/departments/${departmentId}/head`)
    .set('Authorization', `Bearer ${superAdminToken}`)
    .send({});

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});
