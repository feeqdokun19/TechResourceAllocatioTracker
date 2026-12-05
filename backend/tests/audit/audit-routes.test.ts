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

import ActivityLog, {
  ActivityAction,
} from '../../src/modules/audit/models/activity-log.model.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let superAdminToken: string;
let adminToken: string;
let otherAdminToken: string;
let developerToken: string;

let superAdminId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let otherAdminId: mongoose.Types.ObjectId;

const validId = () => new mongoose.Types.ObjectId().toString();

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

  const users = await User.create(
    [
      {
        firstName: 'Audit',
        lastName: 'SuperAdmin',
        email: `${validId()}@example.test`,
        passwordHash: 'test-password-hash',
        employeeId: `TRAT-${validId()}`,
        role: UserRole.SUPER_ADMIN,
        designation: 'Audit Test Super Admin',
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
        departmentId: null,
      },
      {
        firstName: 'Audit',
        lastName: 'AdminOne',
        email: `${validId()}@example.test`,
        passwordHash: 'test-password-hash',
        employeeId: `TRAT-${validId()}`,
        role: UserRole.ADMIN,
        designation: 'Audit Test Admin',
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
        departmentId: null,
      },
      {
        firstName: 'Audit',
        lastName: 'AdminTwo',
        email: `${validId()}@example.test`,
        passwordHash: 'test-password-hash',
        employeeId: `TRAT-${validId()}`,
        role: UserRole.ADMIN,
        designation: 'Audit Test Admin',
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
        departmentId: null,
      },
      {
        firstName: 'Audit',
        lastName: 'Developer',
        email: `${validId()}@example.test`,
        passwordHash: 'test-password-hash',
        employeeId: `TRAT-${validId()}`,
        role: UserRole.DEVELOPER,
        designation: 'Audit Test Developer',
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
        departmentId: null,
      },
    ],
  );

  superAdminId = users[0]._id;
  adminId = users[1]._id;
  otherAdminId = users[2]._id;

  superAdminToken = generateAccessToken(superAdminId.toString());
  adminToken = generateAccessToken(adminId.toString());
  otherAdminToken = generateAccessToken(otherAdminId.toString());
  developerToken = generateAccessToken(users[3]._id.toString());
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

const authenticated = (
  path: string,
  token = adminToken,
) => request(app)
  .get(path)
  .set('Authorization', `Bearer ${token}`);

const createAuditLog = async (
  actorId: mongoose.Types.ObjectId,
  overrides: Record<string, unknown> = {},
) => {
  return ActivityLog.create({
    actorId,
    action: ActivityAction.TASK_CREATED,
    resourceType: 'TASK',
    resourceId: new mongoose.Types.ObjectId(),
    targetUserId: null,
    description: 'Created an audit test task.',
    metadata: {
      internalReference: 'PRIVATE-METADATA',
    },
    ipAddress: '192.0.2.10',
    userAgent: 'Audit Test Agent',
    ...overrides,
  });
};

test('rejects unauthenticated audit requests', async () => {
  const responses = await Promise.all([
    request(app).get('/api/v1/audit'),
    request(app).get(`/api/v1/audit/${validId()}`),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
  }
});

test('rejects audit access for roles other than ADMIN and SUPER_ADMIN', async () => {
  const responses = await Promise.all([
    authenticated('/api/v1/audit', developerToken),
    authenticated(`/api/v1/audit/${validId()}`, developerToken),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 403);
    assert.equal(response.body.success, false);
  }
});

test('ADMIN retrieves only audit records they personally created', async () => {
  await ActivityLog.deleteMany({});

  await createAuditLog(adminId);
  await createAuditLog(otherAdminId);

  const response = await authenticated('/api/v1/audit');

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.length, 1);
  assert.equal(
    response.body.data[0].actorId.toString(),
    adminId.toString(),
  );
});

test('ADMIN cannot filter audit records by actorId', async () => {
  const response = await authenticated(
    `/api/v1/audit?actorId=${otherAdminId.toString()}`,
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test('ADMIN cannot retrieve another administrator audit record by ID', async () => {
  const otherLog = await createAuditLog(otherAdminId);

  const response = await authenticated(
    `/api/v1/audit/${otherLog._id.toString()}`,
  );

  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
});

test('SUPER_ADMIN can retrieve audit records created by different administrators', async () => {
  await ActivityLog.deleteMany({});

  await createAuditLog(adminId);
  await createAuditLog(otherAdminId);

  const response = await authenticated(
    '/api/v1/audit',
    superAdminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.length, 2);
});

test('SUPER_ADMIN can filter audit records by actorId', async () => {
  await ActivityLog.deleteMany({});

  await createAuditLog(adminId);
  await createAuditLog(otherAdminId);

  const response = await authenticated(
    `/api/v1/audit?actorId=${otherAdminId.toString()}`,
    superAdminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 1);
  assert.equal(
    response.body.data[0].actorId.toString(),
    otherAdminId.toString(),
  );
});

test('audit API excludes metadata, IP address and user agent', async () => {
  await ActivityLog.deleteMany({});

  const log = await createAuditLog(adminId);

  const listResponse = await authenticated('/api/v1/audit');

  assert.equal(listResponse.status, 200);

  const listRecord = listResponse.body.data.find(
    (item: { _id: string }) => item._id === log._id.toString(),
  );

  assert.ok(listRecord);
  assert.equal('metadata' in listRecord, false);
  assert.equal('ipAddress' in listRecord, false);
  assert.equal('userAgent' in listRecord, false);

  const detailResponse = await authenticated(
    `/api/v1/audit/${log._id.toString()}`,
  );

  assert.equal(detailResponse.status, 200);
  assert.equal('metadata' in detailResponse.body.data, false);
  assert.equal('ipAddress' in detailResponse.body.data, false);
  assert.equal('userAgent' in detailResponse.body.data, false);
});

test('rejects invalid audit pagination and filters', async () => {
  const responses = await Promise.all([
    authenticated('/api/v1/audit?page=0'),
    authenticated('/api/v1/audit?page=1.5'),
    authenticated('/api/v1/audit?limit=0'),
    authenticated('/api/v1/audit?limit=101'),
    authenticated('/api/v1/audit?resourceId=invalid'),
    authenticated('/api/v1/audit?action=INVALID_ACTION'),
    authenticated('/api/v1/audit?unknownFilter=value'),
    authenticated('/api/v1/audit?from=2026-12-10T00:00:00.000Z&to=2026-12-01T00:00:00.000Z'),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
  }
});

test('rejects invalid audit record IDs', async () => {
  const response = await authenticated('/api/v1/audit/not-a-valid-id');

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('returns pagination information for audit history', async () => {
  await ActivityLog.deleteMany({});

  await createAuditLog(adminId);
  await createAuditLog(adminId);
  await createAuditLog(adminId);

  const response = await authenticated('/api/v1/audit?page=1&limit=2');

  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 2);
  assert.equal(response.body.pagination.page, 1);
  assert.equal(response.body.pagination.limit, 2);
  assert.equal(response.body.pagination.total, 3);
  assert.equal(response.body.pagination.totalPages, 2);
});
