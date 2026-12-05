import test, {
  before,
  beforeEach,
  after,
} from 'node:test';

import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../../src/app.js';

import User, {
  UserRole,
  AccountStatus,
  AvailabilityStatus,
  EmploymentStatus,
} from '../../src/modules/users/models/user.model.js';

import Department, {
  DepartmentStatus,
} from '../../src/modules/departments/models/department.model.js';

import Project, {
  ProjectStatus,
  ProjectPriority,
} from '../../src/modules/projects/models/project.model.js';

import ResourceAllocation, {
  ResourceAllocationStatus,
} from '../../src/modules/resources/models/resource-allocation.model.js';

import ActivityLog from '../../src/modules/audit/models/activity-log.model.js';

import {
  generateAccessToken,
} from '../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

const startDate = '2026-12-01';
const endDate = '2026-12-31';

let departmentId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let projectId: mongoose.Types.ObjectId;

let adminToken: string;
let developerToken: string;

const createUser = async (role: UserRole) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Allocation',
    lastName: 'Route Test',
    email: `allocation-route-${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `ALLOC-ROUTE-${uniqueId}`,
    designation: 'Software Developer',
    role,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId: role === UserRole.ADMIN ? null : departmentId,
    weeklyCapacityHours: 40,
  });
};

const allocationBody = () => ({
  userId: developerId.toString(),
  projectId: projectId.toString(),
  allocatedHours: 20,
  startDate,
  endDate,
});

const createAllocationThroughApi = async (): Promise<string> => {
  const response = await request(app)
    .post('/api/v1/resources/allocations')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(allocationBody());

  assert.equal(response.status, 201);
  assert.equal(response.body.success, true);

  return response.body.data.allocation._id;
};

before(async () => {
  assert.ok(
    mongoUri,
    'TRAT_TEST_MONGODB_URI must be configured.',
  );

  const parsedUri = new URL(mongoUri);

  assert.equal(
    parsedUri.pathname.replace('/', ''),
    TEST_DATABASE,
    'Tests must use the dedicated test database.',
  );

  assert.equal(
    parsedUri.searchParams.get('replicaSet'),
    'rs0',
    'Tests require the rs0 replica set.',
  );

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  await Promise.all([
    User.init(),
    Department.init(),
    Project.init(),
    ResourceAllocation.init(),
    ActivityLog.init(),
  ]);

  const department = await Department.create({
    name: 'Allocation Route Engineering',
    code: 'ARE',
    status: DepartmentStatus.ACTIVE,
  });

  departmentId = department._id;

  const admin = await createUser(UserRole.ADMIN);
  const developer = await createUser(UserRole.DEVELOPER);

  adminId = admin._id;
  developerId = developer._id;

  adminToken = generateAccessToken(adminId.toString());
  developerToken = generateAccessToken(developerId.toString());

  const project = await Project.create({
    name: 'Allocation Route Project',
    code: `ALLOC-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
    departmentId,
    ownerId: adminId,
    createdBy: adminId,
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    targetEndDate: new Date('2026-12-31T23:59:59.999Z'),
    status: ProjectStatus.ACTIVE,
    priority: ProjectPriority.MEDIUM,
    projectMembers: [
      {
        userId: developerId,
        addedBy: adminId,
        addedAt: new Date(),
      },
    ],
  });

  projectId = project._id;
});

beforeEach(async () => {
  await ResourceAllocation.deleteMany({});
  await ActivityLog.deleteMany({});

  await User.updateOne(
    { _id: adminId },
    {
      $set: {
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
      },
    },
  );

  await User.updateOne(
    { _id: developerId },
    {
      $set: {
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
        departmentId,
        allocationRevision: 0,
        availabilityStatus: AvailabilityStatus.FREE,
      },
    },
  );

  await Project.updateOne(
    { _id: projectId },
    {
      $set: {
        status: ProjectStatus.ACTIVE,
      },
    },
  );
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

test(
  'rejects unauthenticated resource allocation creation',
  async () => {
    const response = await request(app)
      .post('/api/v1/resources/allocations')
      .send(allocationBody());

    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
  },
);

test(
  'rejects unexpected fields and prevents clients from supplying the actor ID',
  async () => {
    const response = await request(app)
      .post('/api/v1/resources/allocations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...allocationBody(),
        actorId: developerId.toString(),
      });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
  },
);

test(
  'creates an allocation through the API and records its audit context',
  async () => {
    const response = await request(app)
      .post('/api/v1/resources/allocations')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('User-Agent', 'TRAT allocation route test')
      .send(allocationBody());

    assert.equal(response.status, 201);
    assert.equal(response.body.success, true);

    const allocationId = response.body.data.allocation._id;

    const allocation = await ResourceAllocation.findById(allocationId);

    assert.ok(allocation);
    assert.equal(allocation.userId.toString(), developerId.toString());
    assert.equal(allocation.projectId.toString(), projectId.toString());
    assert.equal(allocation.createdBy.toString(), adminId.toString());
    assert.equal(allocation.allocatedHours, 20);
    assert.equal(allocation.status, ResourceAllocationStatus.ACTIVE);

    const auditLog = await ActivityLog.findOne({
      resourceId: allocation._id,
      action: 'RESOURCE_ALLOCATION_CREATED',
    });

    assert.ok(auditLog);
    assert.equal(auditLog.actorId.toString(), adminId.toString());
    assert.equal(auditLog.targetUserId?.toString(), developerId.toString());
    assert.equal(auditLog.userAgent, 'TRAT allocation route test');
    assert.ok(auditLog.ipAddress);
  },
);

test(
  'prevents a developer from creating resource allocations',
  async () => {
    const response = await request(app)
      .post('/api/v1/resources/allocations')
      .set('Authorization', `Bearer ${developerToken}`)
      .send(allocationBody());

    assert.equal(response.status, 403);
    assert.equal(response.body.success, false);
  },
);

test(
  'updates an active allocation through the API',
  async () => {
    const allocationId = await createAllocationThroughApi();

    const response = await request(app)
      .patch(`/api/v1/resources/allocations/${allocationId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        allocatedHours: 25,
      });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.allocation.allocatedHours, 25);

    const auditLog = await ActivityLog.findOne({
      resourceId: new mongoose.Types.ObjectId(allocationId),
      action: 'RESOURCE_ALLOCATION_UPDATED',
    });

    assert.ok(auditLog);
    assert.equal(auditLog.actorId.toString(), adminId.toString());
  },
);

test(
  'rejects empty allocation updates and malformed allocation IDs',
  async () => {
    const allocationId = await createAllocationThroughApi();

    const emptyUpdate = await request(app)
      .patch(`/api/v1/resources/allocations/${allocationId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    assert.equal(emptyUpdate.status, 400);
    assert.equal(emptyUpdate.body.success, false);

    const invalidId = await request(app)
      .patch('/api/v1/resources/allocations/not-an-object-id')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        allocatedHours: 25,
      });

    assert.equal(invalidId.status, 400);
    assert.equal(invalidId.body.success, false);
  },
);

test(
  'releases an active allocation and records the release reason',
  async () => {
    const allocationId = await createAllocationThroughApi();

    const response = await request(app)
      .post(`/api/v1/resources/allocations/${allocationId}/release`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        reason: 'Project workload has changed.',
      });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(
      response.body.data.allocation.status,
      ResourceAllocationStatus.RELEASED,
    );

    const allocation = await ResourceAllocation.findById(allocationId);

    assert.ok(allocation);
    assert.equal(allocation.releasedBy?.toString(), adminId.toString());
    assert.equal(
      allocation.releaseReason,
      'Project workload has changed.',
    );
    assert.ok(allocation.releasedAt);

    const auditLog = await ActivityLog.findOne({
      resourceId: allocation._id,
      action: 'RESOURCE_ALLOCATION_RELEASED',
    });

    assert.ok(auditLog);
  },
);

test(
  'rejects an invalid release request and repeated release',
  async () => {
    const allocationId = await createAllocationThroughApi();

    const invalidRelease = await request(app)
      .post(`/api/v1/resources/allocations/${allocationId}/release`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        reason: '   ',
      });

    assert.equal(invalidRelease.status, 400);

    const firstRelease = await request(app)
      .post(`/api/v1/resources/allocations/${allocationId}/release`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        reason: 'No longer required.',
      });

    assert.equal(firstRelease.status, 200);

    const repeatedRelease = await request(app)
      .post(`/api/v1/resources/allocations/${allocationId}/release`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        reason: 'Trying to release again.',
      });

    assert.equal(repeatedRelease.status, 409);
    assert.equal(repeatedRelease.body.success, false);
  },
);

test(
  'completes an active allocation through the API',
  async () => {
    const allocationId = await createAllocationThroughApi();

    const response = await request(app)
      .post(`/api/v1/resources/allocations/${allocationId}/complete`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(
      response.body.data.allocation.status,
      ResourceAllocationStatus.COMPLETED,
    );

    const allocation = await ResourceAllocation.findById(allocationId);

    assert.ok(allocation);
    assert.equal(allocation.completedBy?.toString(), adminId.toString());
    assert.ok(allocation.completedAt);

    const auditLog = await ActivityLog.findOne({
      resourceId: allocation._id,
      action: 'RESOURCE_ALLOCATION_COMPLETED',
    });

    assert.ok(auditLog);
  },
);

test(
  'returns 409 when an employee without a department has an allocation released',
  async () => {
    const allocationId = await createAllocationThroughApi();

    await User.updateOne(
      { _id: developerId },
      {
        $unset: {
          departmentId: 1,
        },
      },
    );

    const response = await request(app)
      .post(`/api/v1/resources/allocations/${allocationId}/release`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        reason: 'Testing employee department validation.',
      });

    assert.equal(response.status, 409);
    assert.equal(response.body.success, false);
    assert.match(response.body.message, /Employee must belong to a department/);
  },
);
