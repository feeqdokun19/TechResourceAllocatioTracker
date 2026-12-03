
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

import Skill, {
  SkillCategory,
  SkillStatus,
} from '../../src/modules/skills/models/skill.model.js';

import EmployeeSkill, {
  CompetencyLevel,
  SkillVerificationStatus,
} from '../../src/modules/skills/models/employee-skill.model.js';

import {
  discoverResources,
} from '../../src/modules/resources/services/resource-discovery.service.js';

import {
  ResourceMatchMode,
} from '../../src/modules/resources/validators/resource-discovery.validator.js';

const TEST_DATABASE = 'tech_resource_tracker_test';

const startDate = new Date('2026-12-01T00:00:00.000Z');
const endDate = new Date('2026-12-31T23:59:59.999Z');

let departmentId: mongoose.Types.ObjectId;
let otherDepartmentId: mongoose.Types.ObjectId;

let superAdminId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let departmentalManagerId: mongoose.Types.ObjectId;

let developerId: mongoose.Types.ObjectId;
let secondDeveloperId: mongoose.Types.ObjectId;
let otherDepartmentDeveloperId: mongoose.Types.ObjectId;

let projectId: mongoose.Types.ObjectId;

let typescriptSkillId: mongoose.Types.ObjectId;
let nodeSkillId: mongoose.Types.ObjectId;

const createUser = async (
  overrides: Record<string, unknown> = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Discovery',
    lastName: 'Test',
    email: `discovery-${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `DISC-${uniqueId}`,
    designation: 'Software Developer',
    role: UserRole.DEVELOPER,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId,
    weeklyCapacityHours: 40,
    ...overrides,
  });
};

const createEmployeeSkill = async (
  userId: mongoose.Types.ObjectId,
  skillId: mongoose.Types.ObjectId,
  overrides: Record<string, unknown> = {},
) => {
  return EmployeeSkill.create({
    userId,
    skillId,
    competencyLevel: CompetencyLevel.ADVANCED,
    verificationStatus: SkillVerificationStatus.VERIFIED,
    removedAt: null,
    ...overrides,
  });
};

const discoveryInput = (
  overrides: Record<string, unknown> = {},
) => ({
  projectId: projectId.toString(),
  requiredSkills: [
    typescriptSkillId.toString(),
    nodeSkillId.toString(),
  ],
  matchMode: ResourceMatchMode.ALL,
  startDate,
  endDate,
  requestedHours: 10,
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

  await mongoose.connection.dropDatabase();

  await Promise.all([
    User.init(),
    Department.init(),
    Project.init(),
    ResourceAllocation.init(),
    Skill.init(),
    EmployeeSkill.init(),
  ]);

  const department = await Department.create({
    name: 'Discovery Engineering',
    code: 'DENG',
    status: DepartmentStatus.ACTIVE,
  });

  const otherDepartment = await Department.create({
    name: 'Discovery Operations',
    code: 'DOPS',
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

  const departmentalManager = await createUser({
    role: UserRole.RESOURCE_MANAGER,
    departmentId,
    managerScope: ManagerScope.DEPARTMENTAL,
  });

  const developer = await createUser();

  const secondDeveloper = await createUser();

  const otherDepartmentDeveloper = await createUser({
    departmentId: otherDepartmentId,
  });

  superAdminId = superAdmin._id;
  adminId = admin._id;
  departmentalManagerId = departmentalManager._id;

  developerId = developer._id;
  secondDeveloperId = secondDeveloper._id;
  otherDepartmentDeveloperId = otherDepartmentDeveloper._id;

  const typescript = await Skill.create({
    name: 'TypeScript',
    category: SkillCategory.PROGRAMMING_LANGUAGE,
    createdBy: superAdminId,
    status: SkillStatus.ACTIVE,
  });

  const node = await Skill.create({
    name: 'Node.js',
    category: SkillCategory.FRAMEWORK,
    createdBy: superAdminId,
    status: SkillStatus.ACTIVE,
  });

  typescriptSkillId = typescript._id;
  nodeSkillId = node._id;

  const project = await Project.create({
    name: 'Discovery Test Project',
    code: 'DISCOVERY-TEST',
    departmentId,
    ownerId: adminId,
    createdBy: adminId,
    startDate,
    targetEndDate: endDate,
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
  await EmployeeSkill.deleteMany({});
  await ResourceAllocation.deleteMany({});

  await Skill.updateMany(
    {},
    { $set: { status: SkillStatus.ACTIVE } },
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
  'ALL mode returns only candidates with every required verified skill',
  async () => {
    await createEmployeeSkill(
      developerId,
      typescriptSkillId,
    );

    await createEmployeeSkill(
      developerId,
      nodeSkillId,
    );

    await createEmployeeSkill(
      secondDeveloperId,
      typescriptSkillId,
    );

    const result = await discoverResources(
      superAdminId.toString(),
      discoveryInput(),
    );

    assert.equal(result.candidates.length, 1);

    assert.equal(
      result.candidates[0].employee.id,
      developerId.toString(),
    );

    assert.equal(
      result.candidates[0].matchedSkillCount,
      2,
    );

    assert.equal(
      result.candidates[0].matchPercentage,
      100,
    );
  },
);

test(
  'ANY mode returns candidates matching at least one required skill',
  async () => {
    await createEmployeeSkill(
      developerId,
      typescriptSkillId,
    );

    await createEmployeeSkill(
      developerId,
      nodeSkillId,
    );

    await createEmployeeSkill(
      secondDeveloperId,
      typescriptSkillId,
    );

    const result = await discoverResources(
      superAdminId.toString(),
      discoveryInput({
        matchMode: ResourceMatchMode.ANY,
      }),
    );

    assert.equal(result.candidates.length, 2);

    const partialMatch = result.candidates.find(
      (candidate) =>
        candidate.employee.id === secondDeveloperId.toString(),
    );

    assert.ok(partialMatch);

    assert.equal(partialMatch.matchedSkillCount, 1);
    assert.equal(partialMatch.matchPercentage, 50);
  },
);

test(
  'excludes pending, rejected, and soft-removed employee skills',
  async () => {
    await createEmployeeSkill(
      developerId,
      typescriptSkillId,
      {
        verificationStatus: SkillVerificationStatus.VERIFIED,
      },
    );

    await createEmployeeSkill(
      developerId,
      nodeSkillId,
      {
        verificationStatus: SkillVerificationStatus.PENDING,
      },
    );

    await createEmployeeSkill(
      secondDeveloperId,
      typescriptSkillId,
      {
        verificationStatus: SkillVerificationStatus.REJECTED,
      },
    );

    await createEmployeeSkill(
      secondDeveloperId,
      nodeSkillId,
      {
        verificationStatus: SkillVerificationStatus.VERIFIED,
        removedAt: new Date(),
      },
    );

    const result = await discoverResources(
      superAdminId.toString(),
      discoveryInput(),
    );

    assert.equal(result.candidates.length, 0);
    assert.equal(result.summary.totalCandidates, 0);
  },
);

test(
  'identifies project members and distinguishes allocation readiness',
  async () => {
    for (const userId of [developerId, secondDeveloperId]) {
      await createEmployeeSkill(userId, typescriptSkillId);
      await createEmployeeSkill(userId, nodeSkillId);
    }

    const result = await discoverResources(
      superAdminId.toString(),
      discoveryInput(),
    );

    const member = result.candidates.find(
      (candidate) =>
        candidate.employee.id === developerId.toString(),
    );

    const nonMember = result.candidates.find(
      (candidate) =>
        candidate.employee.id === secondDeveloperId.toString(),
    );

    assert.ok(member);
    assert.ok(nonMember);

    assert.equal(member.isProjectMember, true);
    assert.equal(member.allocationReady, true);

    assert.equal(nonMember.isProjectMember, false);
    assert.equal(nonMember.allocationReady, false);

    assert.equal(result.summary.totalCandidates, 2);
    assert.equal(result.summary.allocationReadyCandidates, 1);
    assert.equal(
      result.summary.candidatesRequiringProjectMembership,
      1,
    );
  },
);

test(
  'marks candidates without sufficient capacity as not allocation-ready',
  async () => {
    await createEmployeeSkill(developerId, typescriptSkillId);
    await createEmployeeSkill(developerId, nodeSkillId);

    await ResourceAllocation.create({
      userId: developerId,
      projectId,
      allocatedHours: 35,
      startDate,
      endDate,
      status: ResourceAllocationStatus.ACTIVE,
      createdBy: adminId,
    });

    const result = await discoverResources(
      superAdminId.toString(),
      discoveryInput({
        requestedHours: 10,
      }),
    );

    assert.equal(result.candidates.length, 1);

    assert.equal(
      result.candidates[0].capacity.minimumAvailableHours,
      5,
    );

    assert.equal(
      result.candidates[0].capacity.hasSufficientCapacity,
      false,
    );

    assert.equal(result.candidates[0].allocationReady, false);

    assert.equal(
      result.summary.candidatesWithoutSufficientCapacity,
      1,
    );
  },
);

test(
  'departmental managers cannot discover candidates outside their department',
  async () => {
    await createEmployeeSkill(
      otherDepartmentDeveloperId,
      typescriptSkillId,
    );

    await createEmployeeSkill(
      otherDepartmentDeveloperId,
      nodeSkillId,
    );

    const result = await discoverResources(
      departmentalManagerId.toString(),
      discoveryInput(),
    );

    assert.equal(result.candidates.length, 0);
  },
);

test(
  'rejects discovery when a requested skill is inactive',
  async () => {
    await Skill.updateOne(
      { _id: nodeSkillId },
      { $set: { status: SkillStatus.INACTIVE } },
    );

    await assert.rejects(
      discoverResources(
        superAdminId.toString(),
        discoveryInput(),
      ),
      /missing or inactive/i,
    );
  },
);


test(
  'excludes developers with inactive accounts or employment',
  async () => {
    const inactiveAccountDeveloper = await createUser({
      accountStatus: AccountStatus.SUSPENDED,
    });

    const inactiveEmploymentDeveloper = await createUser({
      employmentStatus: EmploymentStatus.INACTIVE,
    });

    for (const userId of [
      inactiveAccountDeveloper._id,
      inactiveEmploymentDeveloper._id,
    ]) {
      await createEmployeeSkill(userId, typescriptSkillId);
      await createEmployeeSkill(userId, nodeSkillId);
    }

    const result = await discoverResources(
      superAdminId.toString(),
      discoveryInput(),
    );

    assert.equal(result.candidates.length, 0);
  },
);

test(
  'excludes candidates belonging to inactive departments',
  async () => {
    await Department.updateOne(
      { _id: otherDepartmentId },
      { $set: { status: DepartmentStatus.INACTIVE } },
    );

    await createEmployeeSkill(
      otherDepartmentDeveloperId,
      typescriptSkillId,
    );

    await createEmployeeSkill(
      otherDepartmentDeveloperId,
      nodeSkillId,
    );

    const result = await discoverResources(
      superAdminId.toString(),
      discoveryInput({
        matchMode: ResourceMatchMode.ANY,
      }),
    );

    assert.equal(result.candidates.length, 0);
  },
);

test(
  'discovery does not mutate project membership, availability, or allocations',
  async () => {
    await createEmployeeSkill(developerId, typescriptSkillId);
    await createEmployeeSkill(developerId, nodeSkillId);

    await User.updateOne(
      { _id: developerId },
      { $set: { availabilityStatus: 'OOO' } },
    );

    const projectBefore = await Project.findById(projectId).lean();
    const userBefore = await User.findById(developerId).lean();
    const allocationsBefore = await ResourceAllocation.find({
      userId: developerId,
    }).lean();

    assert.ok(projectBefore);
    assert.ok(userBefore);

    const result = await discoverResources(
      superAdminId.toString(),
      discoveryInput(),
    );

    assert.equal(result.candidates.length, 1);

    const projectAfter = await Project.findById(projectId).lean();
    const userAfter = await User.findById(developerId).lean();
    const allocationsAfter = await ResourceAllocation.find({
      userId: developerId,
    }).lean();

    assert.ok(projectAfter);
    assert.ok(userAfter);

    assert.deepEqual(
      projectAfter.projectMembers,
      projectBefore.projectMembers,
    );

    assert.equal(
      userAfter.availabilityStatus,
      userBefore.availabilityStatus,
    );

    assert.deepEqual(
      allocationsAfter,
      allocationsBefore,
    );
  },
);
