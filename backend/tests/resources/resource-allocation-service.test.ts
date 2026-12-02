import test, {
  before,
  beforeEach,
  after,
} from 'node:test';

import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  UserRole,
  AccountStatus,
  AvailabilityStatus,
  EmploymentStatus,
  ManagerScope,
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
  createResourceAllocation,
  updateResourceAllocation,
  releaseResourceAllocation,
  completeResourceAllocation,
} from '../../src/modules/resources/services/resource-allocation.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';

let connection: mongoose.Connection;

let departmentId: mongoose.Types.ObjectId;
let otherDepartmentId: mongoose.Types.ObjectId;

let superAdminId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let centralManagerId: mongoose.Types.ObjectId;
let departmentalManagerId: mongoose.Types.ObjectId;
let miniAdminId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let stakeholderId: mongoose.Types.ObjectId;

let projectId: mongoose.Types.ObjectId;
let otherDepartmentProjectId: mongoose.Types.ObjectId;

const startDate = new Date('2026-12-01T00:00:00.000Z');
const endDate = new Date('2026-12-31T23:59:59.999Z');

const createUser = async (
  overrides: Record<string, unknown> = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Test',
    lastName: 'User',
    email: `test-${uniqueId}@example.com`,
    passwordHash: 'test-password-hash',
    employeeId: `EMP-${uniqueId}`,
    designation: 'Software Developer',
    role: UserRole.DEVELOPER,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId,
    weeklyCapacityHours: 40,
    ...overrides,
  });
};

const createProject = async (
  overrides: Record<string, unknown> = {},
) => {
  return Project.create({
    name: 'Resource Allocation Test Project',
    code: `TEST-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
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
    ...overrides,
  });
};

const allocationInput = (
  overrides: Record<string, unknown> = {},
) => ({
  userId: developerId.toString(),
  projectId: projectId.toString(),
  allocatedHours: 20,
  startDate,
  endDate,
  actorId: adminId.toString(),
  ...overrides,
});

before(async () => {
  const uri = process.env.TRAT_TEST_MONGODB_URI;

  assert.ok(
    uri,
    'TRAT_TEST_MONGODB_URI must be configured.',
  );

  const parsedUri = new URL(uri);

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

  await mongoose.connect(uri);

  connection = mongoose.connection;

  await connection.dropDatabase();

  await Promise.all([
    User.init(),
    Department.init(),
    Project.init(),
    ResourceAllocation.init(),
    ActivityLog.init(),
  ]);

  const department = await Department.create({
    name: 'Engineering',
    code: 'ENG',
    status: DepartmentStatus.ACTIVE,
  });

  const otherDepartment = await Department.create({
    name: 'Operations',
    code: 'OPS',
    status: DepartmentStatus.ACTIVE,
  });

  departmentId = department._id;
  otherDepartmentId = otherDepartment._id;

  const superAdmin = await createUser({
    role: UserRole.SUPER_ADMIN,
    departmentId: null,
  });

  const admin = await createUser({
    role: UserRole.ADMIN,
    departmentId: null,
  });

  const centralManager = await createUser({
    role: UserRole.RESOURCE_MANAGER,
    departmentId: null,
    managerScope: ManagerScope.CENTRAL,
  });

  const departmentalManager = await createUser({
    role: UserRole.RESOURCE_MANAGER,
    departmentId,
    managerScope: ManagerScope.DEPARTMENTAL,
  });

  const miniAdmin = await createUser({
    role: UserRole.MINI_ADMIN,
  });

  const developer = await createUser({
    role: UserRole.DEVELOPER,
  });

  const stakeholder = await createUser({
    role: UserRole.STAKEHOLDER,
  });

  superAdminId = superAdmin._id;
  adminId = admin._id;
  centralManagerId = centralManager._id;
  departmentalManagerId = departmentalManager._id;
  miniAdminId = miniAdmin._id;
  developerId = developer._id;
  stakeholderId = stakeholder._id;

  const project = await createProject();

  const otherProject = await createProject({
    name: 'Operations Test Project',
    code: `OPS-${new mongoose.Types.ObjectId().toString().slice(-8)}`,
    departmentId: otherDepartmentId,
  });

  projectId = project._id;
  otherDepartmentProjectId = otherProject._id;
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
      allocationRevision: 0,
      availabilityStatus: AvailabilityStatus.FREE,
    },
  },
);

  await User.updateOne(
    { _id: developerId },
    {
      $set: {
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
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
  if (connection) {
    await connection.dropDatabase();
  }

  await mongoose.disconnect();
});

test(
  'creates an allocation and records its audit log',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput({
        actorId: adminId.toString(),
      }),
      {
        ipAddress: '127.0.0.1',
        userAgent: 'TRAT integration test',
      },
    );

    assert.equal(
      allocation.userId.toString(),
      developerId.toString(),
    );

    assert.equal(
      allocation.projectId.toString(),
      projectId.toString(),
    );

    assert.equal(allocation.allocatedHours, 20);

    assert.equal(
      allocation.status,
      ResourceAllocationStatus.ACTIVE,
    );

const auditLog = await ActivityLog.findOne({
  resourceId: allocation._id,
  action: 'RESOURCE_ALLOCATION_CREATED',
});

    assert.ok(auditLog);
    assert.equal(
      auditLog.targetUserId?.toString(),
      developerId.toString(),
    );

    assert.equal(auditLog.ipAddress, '127.0.0.1');
    assert.equal(
      auditLog.userAgent,
      'TRAT integration test',
    );
  },
);

test(
  'allows SUPER_ADMIN to allocate resources',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput({
        actorId: superAdminId.toString(),
      }),
    );

    assert.ok(allocation._id);
  },
);

test(
  'allows ADMIN to allocate resources',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput({
        actorId: adminId.toString(),
      }),
    );

    assert.ok(allocation._id);
  },
);

test(
  'allows CENTRAL RESOURCE_MANAGER to allocate across departments',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput({
        projectId: otherDepartmentProjectId.toString(),
        actorId: centralManagerId.toString(),
      }),
    );

    assert.ok(allocation._id);
  },
);

test(
  'allows DEPARTMENTAL RESOURCE_MANAGER to allocate within their department',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput({
        actorId: departmentalManagerId.toString(),
      }),
    );

    assert.ok(allocation._id);
  },
);

test(
  'rejects DEPARTMENTAL RESOURCE_MANAGER allocating to another project department',
  async () => {
    await assert.rejects(
      createResourceAllocation(
        allocationInput({
          projectId: otherDepartmentProjectId.toString(),
          actorId: departmentalManagerId.toString(),
        }),
      ),
      /only manage allocations within their department/i,
    );
  },
);

test(
  'rejects DEPARTMENTAL RESOURCE_MANAGER allocating to an employee in another department',
  async () => {
    const otherDeveloper = await createUser({
      departmentId: otherDepartmentId,
    });

    await Project.updateOne(
      { _id: projectId },
      {
        $push: {
          projectMembers: {
            userId: otherDeveloper._id,
            addedBy: adminId,
            addedAt: new Date(),
          },
        },
      },
    );

    await assert.rejects(
      createResourceAllocation(
        allocationInput({
          userId: otherDeveloper._id.toString(),
          actorId: departmentalManagerId.toString(),
        }),
      ),
      /only manage allocations within their department/i,
    );
  },
);

test(
  'rejects MINI_ADMIN allocation attempts',
  async () => {
    await assert.rejects(
      createResourceAllocation(
        allocationInput({
          actorId: miniAdminId.toString(),
        }),
      ),
      /not authorised/i,
    );
  },
);

test(
  'rejects DEVELOPER allocation attempts',
  async () => {
    await assert.rejects(
      createResourceAllocation(
        allocationInput({
          actorId: developerId.toString(),
        }),
      ),
      /not authorised/i,
    );
  },
);

test(
  'rejects STAKEHOLDER allocation attempts',
  async () => {
    await assert.rejects(
      createResourceAllocation(
        allocationInput({
          actorId: stakeholderId.toString(),
        }),
      ),
      /not authorised/i,
    );
  },
);

test(
  'rejects employees who are not project members',
  async () => {
    const anotherDeveloper = await createUser();

    await assert.rejects(
      createResourceAllocation(
        allocationInput({
          userId: anotherDeveloper._id.toString(),
        }),
      ),
      /existing member of the project/i,
    );
  },
);

test(
  'rejects inactive developer accounts',
  async () => {
    await User.updateOne(
      { _id: developerId },
      { $set: { accountStatus: AccountStatus.SUSPENDED } },
    );

    await assert.rejects(
      createResourceAllocation(allocationInput()),
      /active DEVELOPER employees/i,
    );
  },
);

test(
  'rejects developers with inactive employment',
  async () => {
    await User.updateOne(
      { _id: developerId },
      { $set: { employmentStatus: EmploymentStatus.INACTIVE } },
    );

    await assert.rejects(
      createResourceAllocation(allocationInput()),
      /active DEVELOPER employees/i,
    );
  },
);

test(
  'rejects inactive allocation managers',
  async () => {
    await User.updateOne(
      { _id: adminId },
      { $set: { accountStatus: AccountStatus.SUSPENDED } },
    );

    await assert.rejects(
      createResourceAllocation(allocationInput()),
      /active account and active employment/i,
    );
  },
);

test(
  'rejects projects that are not PLANNING or ACTIVE',
  async () => {
    await Project.updateOne(
      { _id: projectId },
      { $set: { status: ProjectStatus.ON_HOLD } },
    );

    await assert.rejects(
      createResourceAllocation(allocationInput()),
      /PLANNING or ACTIVE projects/i,
    );
  },
);

test(
  'rejects allocation dates outside the project date range',
  async () => {
    await assert.rejects(
      createResourceAllocation(
        allocationInput({
          startDate: new Date('2026-11-30T00:00:00.000Z'),
        }),
      ),
      /within the project date range/i,
    );
  },
);

test(
  'rejects allocation when weekly capacity would be exceeded',
  async () => {
    await ResourceAllocation.create({
      userId: developerId,
      projectId,
      allocatedHours: 30,
      startDate,
      endDate,
      status: ResourceAllocationStatus.ACTIVE,
      createdBy: adminId,
    });

    await assert.rejects(
      createResourceAllocation(
        allocationInput({
          allocatedHours: 15,
        }),
      ),
      /employee capacity/i
    );
  },
);

test(
  'rolls back allocation revision when capacity validation fails',
  async () => {
    await ResourceAllocation.create({
      userId: developerId,
      projectId,
      allocatedHours: 40,
      startDate,
      endDate,
      status: ResourceAllocationStatus.ACTIVE,
      createdBy: adminId,
    });

    const before = await User.findById(developerId)
      .select('+allocationRevision');

    const revisionBefore = before?.allocationRevision;

    await assert.rejects(
      createResourceAllocation(
        allocationInput({
          allocatedHours: 5,
        }),
      ),
      /employee capacity/i,
    );

    const afterUser = await User.findById(developerId)
      .select('+allocationRevision');

    assert.equal(
      afterUser?.allocationRevision,
      revisionBefore,
    );

    assert.equal(
      await ActivityLog.countDocuments({}),
      0,
    );
  },
);

test(
  'normalizes allocation dates to inclusive UTC calendar days',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput({
        startDate: new Date('2026-12-05T14:30:00.000Z'),
        endDate: new Date('2026-12-15T09:15:00.000Z'),
      }),
    );

    assert.equal(
      allocation.startDate.toISOString(),
      '2026-12-05T00:00:00.000Z',
    );

    assert.equal(
      allocation.endDate.toISOString(),
      '2026-12-15T23:59:59.999Z',
    );
  },
);

test(
  'prevents concurrent allocations from exceeding employee capacity',
  async () => {
    const results = await Promise.allSettled([
      createResourceAllocation(
        allocationInput({ allocatedHours: 25 }),
      ),
      createResourceAllocation(
        allocationInput({ allocatedHours: 25 }),
      ),
    ]);

    const successfulRequests = results.filter(
      (result) => result.status === 'fulfilled',
    );

    const failedRequests = results.filter(
      (result) => result.status === 'rejected',
    );

    assert.equal(
      successfulRequests.length,
      1,
      'Exactly one concurrent allocation should succeed.',
    );

    assert.equal(
      failedRequests.length,
      1,
      'The other concurrent allocation should be rejected.',
    );

    const allocations = await ResourceAllocation.find({
      userId: developerId,
      status: ResourceAllocationStatus.ACTIVE,
    });

    assert.equal(allocations.length, 1);

    assert.equal(allocations[0]?.allocatedHours, 25);

    assert.equal(
      await ActivityLog.countDocuments({}),
      1,
      'Only the successful allocation should create an audit log.',
    );

    const employee = await User.findById(developerId)
      .select('+allocationRevision');

    assert.equal(employee?.allocationRevision, 1);
  },
);

test(
  'updates an active allocation and records before-and-after audit data',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    const updated = await updateResourceAllocation({
      allocationId: allocation._id.toString(),
      actorId: adminId.toString(),
      allocatedHours: 25,
      startDate: new Date('2026-12-05T00:00:00.000Z'),
    });

    assert.equal(updated.allocatedHours, 25);

    assert.equal(
      updated.startDate.toISOString(),
      '2026-12-05T00:00:00.000Z',
    );

    assert.equal(
      updated.endDate.toISOString(),
      endDate.toISOString(),
    );

    assert.equal(
      updated.status,
      ResourceAllocationStatus.ACTIVE,
    );

  const auditLog = await ActivityLog.findOne({
  resourceId: allocation._id,
  action: 'RESOURCE_ALLOCATION_UPDATED',
});

    assert.ok(auditLog);
    assert.equal(auditLog.action, 'RESOURCE_ALLOCATION_UPDATED');

    assert.equal(
      await ActivityLog.countDocuments({
        resourceId: allocation._id,
      }),
      2,
      'Creation and adjustment should each have an audit record.',
    );
  },
);

test(
  'rejects adjustment of RELEASED allocations',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    await ResourceAllocation.updateOne(
      { _id: allocation._id },
      { $set: { status: ResourceAllocationStatus.RELEASED } },
    );

    await assert.rejects(
      updateResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
        allocatedHours: 25,
      }),
      /only ACTIVE resource allocations/i,
    );
  },
);

test(
  'rejects adjustment of COMPLETED allocations',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    await ResourceAllocation.updateOne(
      { _id: allocation._id },
      { $set: { status: ResourceAllocationStatus.COMPLETED } },
    );

    await assert.rejects(
      updateResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
        allocatedHours: 25,
      }),
      /only ACTIVE resource allocations/i,
    );
  },
);

test(
  'rejects adjustment that exceeds employee capacity',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput({
        allocatedHours: 20,
      }),
    );

    await ResourceAllocation.create({
      userId: developerId,
      projectId,
      allocatedHours: 25,
      startDate,
      endDate,
      status: ResourceAllocationStatus.ACTIVE,
      createdBy: adminId,
    });

    await assert.rejects(
      updateResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
        allocatedHours: 20,
      }),
      /employee capacity/i,
    );

    const unchanged = await ResourceAllocation.findById(
      allocation._id,
    );

    assert.equal(unchanged?.allocatedHours, 20);
  },
);

test(
  'excludes the current allocation when checking adjustment capacity',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput({
        allocatedHours: 20,
      }),
    );

    const updated = await updateResourceAllocation({
      allocationId: allocation._id.toString(),
      actorId: adminId.toString(),
      allocatedHours: 40,
    });

    assert.equal(updated.allocatedHours, 40);

    assert.equal(
      await ResourceAllocation.countDocuments({
        userId: developerId,
        status: ResourceAllocationStatus.ACTIVE,
      }),
      1,
    );
  },
);

test(
  'allows DEPARTMENTAL RESOURCE_MANAGER to adjust allocations within their department',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    const updated = await updateResourceAllocation({
      allocationId: allocation._id.toString(),
      actorId: departmentalManagerId.toString(),
      allocatedHours: 30,
    });

    assert.equal(updated.allocatedHours, 30);
  },
);

test(
  'rejects DEPARTMENTAL RESOURCE_MANAGER adjusting an allocation outside their department',
  async () => {
    const otherDeveloper = await createUser({
      departmentId: otherDepartmentId,
    });

    const otherProject = await Project.findById(
      otherDepartmentProjectId,
    );

    assert.ok(otherProject);

    await Project.updateOne(
      { _id: otherDepartmentProjectId },
      {
        $push: {
          projectMembers: {
            userId: otherDeveloper._id,
            addedBy: adminId,
            addedAt: new Date(),
          },
        },
      },
    );

    const allocation = await createResourceAllocation(
      allocationInput({
        userId: otherDeveloper._id.toString(),
        projectId: otherDepartmentProjectId.toString(),
        actorId: centralManagerId.toString(),
      }),
    );

    await assert.rejects(
      updateResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: departmentalManagerId.toString(),
        allocatedHours: 25,
      }),
      /only manage allocations within their department/i,
    );
  },
);

test(
  'rejects adjustment dates outside the project date range',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    await assert.rejects(
      updateResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
        startDate: new Date('2026-11-30T00:00:00.000Z'),
      }),
      /within the project date range/i,
    );
  },
);

test(
  'rolls back allocation revision and audit log when adjustment fails',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    const before = await User.findById(developerId)
      .select('+allocationRevision');

    const revisionBefore = before?.allocationRevision;

    await assert.rejects(
      updateResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
        allocatedHours: 50,
      }),
      /employee capacity/i,
    );

    const afterUser = await User.findById(developerId)
      .select('+allocationRevision');

    const unchanged = await ResourceAllocation.findById(
      allocation._id,
    );

    assert.equal(
      afterUser?.allocationRevision,
      revisionBefore,
    );

    assert.equal(unchanged?.allocatedHours, 20);

    assert.equal(
      await ActivityLog.countDocuments({
        resourceId: allocation._id,
      }),
      1,
      'The failed adjustment must not create an audit log.',
    );
  },
);

test(
  'releases an active allocation and records release metadata and audit log',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    const released = await releaseResourceAllocation({
      allocationId: allocation._id.toString(),
      actorId: adminId.toString(),
      reason: 'Project workload has been reduced.',
    });

    assert.equal(
      released.status,
      ResourceAllocationStatus.RELEASED,
    );

    assert.equal(
      released.releasedBy?.toString(),
      adminId.toString(),
    );

    assert.ok(released.releasedAt instanceof Date);

    assert.equal(
      released.releaseReason,
      'Project workload has been reduced.',
    );

    assert.equal(
      await ResourceAllocation.countDocuments({
        _id: allocation._id,
      }),
      1,
      'Released allocations must be retained as history.',
    );

    const auditLog = await ActivityLog.findOne({
      resourceId: allocation._id,
      action: 'RESOURCE_ALLOCATION_RELEASED',
    });

    assert.ok(auditLog);
    assert.equal(
      auditLog.targetUserId?.toString(),
      developerId.toString(),
    );
  },
);

test(
  'rejects release when the allocation is already RELEASED',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    await releaseResourceAllocation({
      allocationId: allocation._id.toString(),
      actorId: adminId.toString(),
      reason: 'First release.',
    });

    await assert.rejects(
      releaseResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
        reason: 'Second release.',
      }),
      /only ACTIVE resource allocations can be released/i,
    );
  },
);

test(
  'rejects release of COMPLETED allocations',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    await ResourceAllocation.updateOne(
      { _id: allocation._id },
      { $set: { status: ResourceAllocationStatus.COMPLETED } },
    );

    await assert.rejects(
      releaseResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
        reason: 'Attempted release.',
      }),
      /only ACTIVE resource allocations can be released/i,
    );
  },
);

test(
  'rejects release without a valid reason',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    await assert.rejects(
      releaseResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
        reason: '   ',
      }),
      /release reason is required/i,
    );

    await assert.rejects(
      releaseResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
        reason: 'R'.repeat(501),
      }),
      /release reason is required/i,
    );
  },
);

test(
  'rejects DEPARTMENTAL RESOURCE_MANAGER releasing an allocation outside their department',
  async () => {
    const otherDeveloper = await createUser({
      departmentId: otherDepartmentId,
    });

    await Project.updateOne(
      { _id: otherDepartmentProjectId },
      {
        $push: {
          projectMembers: {
            userId: otherDeveloper._id,
            addedBy: adminId,
            addedAt: new Date(),
          },
        },
      },
    );

    const allocation = await createResourceAllocation(
      allocationInput({
        userId: otherDeveloper._id.toString(),
        projectId: otherDepartmentProjectId.toString(),
        actorId: centralManagerId.toString(),
      }),
    );

    await assert.rejects(
      releaseResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: departmentalManagerId.toString(),
        reason: 'Attempted cross-department release.',
      }),
      /only manage allocations within their department/i,
    );

    const unchanged = await ResourceAllocation.findById(
      allocation._id,
    );

    assert.equal(
      unchanged?.status,
      ResourceAllocationStatus.ACTIVE,
    );
  },
);

test(
  'completes an active allocation and records completion metadata and audit log',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    const completed = await completeResourceAllocation({
      allocationId: allocation._id.toString(),
      actorId: adminId.toString(),
    });

    assert.equal(
      completed.status,
      ResourceAllocationStatus.COMPLETED,
    );

    assert.equal(
      completed.completedBy?.toString(),
      adminId.toString(),
    );

    assert.ok(completed.completedAt instanceof Date);

    assert.equal(
      await ResourceAllocation.countDocuments({
        _id: allocation._id,
      }),
      1,
      'Completed allocations must be retained as history.',
    );

    const auditLog = await ActivityLog.findOne({
      resourceId: allocation._id,
      action: 'RESOURCE_ALLOCATION_COMPLETED',
    });

    assert.ok(auditLog);

    assert.equal(
      auditLog.targetUserId?.toString(),
      developerId.toString(),
    );
  },
);

test(
  'rejects completion when the allocation is already COMPLETED',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    await completeResourceAllocation({
      allocationId: allocation._id.toString(),
      actorId: adminId.toString(),
    });

    await assert.rejects(
      completeResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
      }),
      /only ACTIVE resource allocations can be completed/i,
    );
  },
);

test(
  'rejects completion of RELEASED allocations',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    await releaseResourceAllocation({
      allocationId: allocation._id.toString(),
      actorId: adminId.toString(),
      reason: 'Project requirements changed.',
    });

    await assert.rejects(
      completeResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
      }),
      /only ACTIVE resource allocations can be completed/i,
    );
  },
);

test(
  'rejects DEPARTMENTAL RESOURCE_MANAGER completing an allocation outside their department',
  async () => {
    const otherDeveloper = await createUser({
      departmentId: otherDepartmentId,
    });

    await Project.updateOne(
      { _id: otherDepartmentProjectId },
      {
        $push: {
          projectMembers: {
            userId: otherDeveloper._id,
            addedBy: adminId,
            addedAt: new Date(),
          },
        },
      },
    );

    const allocation = await createResourceAllocation(
      allocationInput({
        userId: otherDeveloper._id.toString(),
        projectId: otherDepartmentProjectId.toString(),
        actorId: centralManagerId.toString(),
      }),
    );

    await assert.rejects(
      completeResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: departmentalManagerId.toString(),
      }),
      /only manage allocations within their department/i,
    );

    const unchanged = await ResourceAllocation.findById(
      allocation._id,
    );

    assert.equal(
      unchanged?.status,
      ResourceAllocationStatus.ACTIVE,
    );
  },
);

test(
  'rolls back allocation revision and audit log when completion fails',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput(),
    );

    const before = await User.findById(developerId)
      .select('+allocationRevision');

    const revisionBefore = before?.allocationRevision;

    // Temporarily remove the employee's department.
    await User.updateOne(
      { _id: developerId },
      { $unset: { departmentId: 1 } },
    );

    await assert.rejects(
      completeResourceAllocation({
        allocationId: allocation._id.toString(),
        actorId: adminId.toString(),
      }),
      /employee must belong to a department/i,
    );

    // Restore the department.
    await User.updateOne(
      { _id: developerId },
      { $set: { departmentId } },
    );

    const afterUser = await User.findById(developerId)
      .select('+allocationRevision');

    const unchanged = await ResourceAllocation.findById(
      allocation._id,
    );

    assert.equal(
      afterUser?.allocationRevision,
      revisionBefore,
    );

    assert.equal(
      unchanged?.status,
      ResourceAllocationStatus.ACTIVE,
    );

    assert.equal(
      await ActivityLog.countDocuments({
        resourceId: allocation._id,
      }),
      1,
      'Failed completion must not create an audit log.',
    );
  },
);

test(
  'sets availability to PARTIALLY_ALLOCATED when an employee has unused capacity',
  async () => {
    await createResourceAllocation(
      allocationInput({ allocatedHours: 20 }),
    );

    const employee = await User.findById(developerId);

    assert.equal(
      employee?.availabilityStatus,
      AvailabilityStatus.PARTIALLY_ALLOCATED,
    );
  },
);

test(
  'sets availability to FULLY_ALLOCATED when an employee reaches weekly capacity',
  async () => {
    await createResourceAllocation(
      allocationInput({ allocatedHours: 40 }),
    );

    const employee = await User.findById(developerId);

    assert.equal(
      employee?.availabilityStatus,
      AvailabilityStatus.FULLY_ALLOCATED,
    );
  },
);

test(
  'returns availability to FREE after the employee allocation is released',
  async () => {
    const allocation = await createResourceAllocation(
      allocationInput({ allocatedHours: 20 }),
    );

    await releaseResourceAllocation({
      allocationId: allocation._id.toString(),
      actorId: adminId.toString(),
      reason: 'Allocation no longer required.',
    });

    const employee = await User.findById(developerId);

    assert.equal(
      employee?.availabilityStatus,
      AvailabilityStatus.FREE,
    );
  },
);

test(
  'preserves OOO availability when an allocation is created',
  async () => {
    await User.updateOne(
      { _id: developerId },
      {
        $set: {
          availabilityStatus: AvailabilityStatus.OOO,
        },
      },
    );

    await createResourceAllocation(
      allocationInput({ allocatedHours: 20 }),
    );

    const employee = await User.findById(developerId);

    assert.equal(
      employee?.availabilityStatus,
      AvailabilityStatus.OOO,
    );
  },
);