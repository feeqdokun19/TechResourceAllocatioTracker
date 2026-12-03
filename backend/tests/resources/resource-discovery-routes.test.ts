
import test, {
  before,
  after,
} from 'node:test';

import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../../src/app.js';

import User, {
  UserRole,
  AccountStatus,
  EmploymentStatus,
} from '../../src/modules/users/models/user.model.js';

import Department, {
  DepartmentStatus,
} from '../../src/modules/departments/models/department.model.js';

import Project, {
  ProjectStatus,
  ProjectPriority,
} from '../../src/modules/projects/models/project.model.js';

import Skill, {
  SkillCategory,
} from '../../src/modules/skills/models/skill.model.js';

import EmployeeSkill, {
  CompetencyLevel,
  SkillVerificationStatus,
} from '../../src/modules/skills/models/employee-skill.model.js';

import {
  generateAccessToken,
} from '../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

const startDate = new Date('2026-12-01T00:00:00.000Z');
const endDate = new Date('2026-12-31T23:59:59.999Z');

let departmentId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let stakeholderId: mongoose.Types.ObjectId;
let projectId: mongoose.Types.ObjectId;
let typescriptSkillId: mongoose.Types.ObjectId;
let nodeSkillId: mongoose.Types.ObjectId;

let adminToken: string;
let developerToken: string;
let stakeholderToken: string;

const createUser = async (
  role: UserRole = UserRole.DEVELOPER,
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Discovery',
    lastName: 'Route Test',
    email: `discovery-route-${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `DISC-ROUTE-${uniqueId}`,
    designation: 'Software Developer',
    role,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId:
      role === UserRole.ADMIN || role === UserRole.STAKEHOLDER
        ? null
        : departmentId,
    weeklyCapacityHours: 40,
  });
};

const discoveryUrl = '/api/v1/resources/discover';

const discoveryBody = () => ({
  projectId: projectId.toString(),
  requiredSkills: [
    typescriptSkillId.toString(),
    nodeSkillId.toString(),
  ],
  startDate: startDate.toISOString(),
  endDate: endDate.toISOString(),
  requestedHours: 10,
});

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
    Skill.init(),
    EmployeeSkill.init(),
  ]);

  const department = await Department.create({
    name: 'Discovery Route Engineering',
    code: 'DRE',
    status: DepartmentStatus.ACTIVE,
  });

  departmentId = department._id;

  const admin = await createUser(UserRole.ADMIN);
  const developer = await createUser();
  const stakeholder = await createUser(UserRole.STAKEHOLDER);

  adminId = admin._id;
  developerId = developer._id;
  stakeholderId = stakeholder._id;

  adminToken = generateAccessToken(adminId.toString());
  developerToken = generateAccessToken(developerId.toString());
  stakeholderToken = generateAccessToken(stakeholderId.toString());

  const typescript = await Skill.create({
    name: 'Discovery Route TypeScript',
    category: SkillCategory.PROGRAMMING_LANGUAGE,
    createdBy: adminId,
  });

  const node = await Skill.create({
    name: 'Discovery Route Node',
    category: SkillCategory.FRAMEWORK,
    createdBy: adminId,
  });

  typescriptSkillId = typescript._id;
  nodeSkillId = node._id;

  await EmployeeSkill.create([
    {
      userId: developerId,
      skillId: typescriptSkillId,
      competencyLevel: CompetencyLevel.ADVANCED,
      verificationStatus: SkillVerificationStatus.VERIFIED,
      removedAt: null,
    },
    {
      userId: developerId,
      skillId: nodeSkillId,
      competencyLevel: CompetencyLevel.INTERMEDIATE,
      verificationStatus: SkillVerificationStatus.VERIFIED,
      removedAt: null,
    },
  ]);

  const project = await Project.create({
    name: 'Discovery Route Project',
    code: 'DISC-ROUTE',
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
  'rejects unauthenticated resource discovery requests',
  async () => {
    const response = await request(app)
      .post(discoveryUrl)
      .send(discoveryBody());

    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
  },
);

test(
  'rejects invalid resource discovery request bodies',
  async () => {
    const response = await request(app)
      .post(discoveryUrl)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...discoveryBody(),
        unexpectedField: true,
      });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
  },
);

test(
  'allows an admin to discover resources through the API',
  async () => {
    const response = await request(app)
      .post(discoveryUrl)
      .set('Authorization', `Bearer ${adminToken}`)
      .send(discoveryBody());

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);

    assert.equal(
      response.body.data.project.id,
      projectId.toString(),
    );

    assert.equal(
      response.body.data.summary.totalCandidates,
      1,
    );

    assert.equal(
      response.body.data.candidates[0].employee.id,
      developerId.toString(),
    );

    assert.equal(
      response.body.data.candidates[0].allocationReady,
      true,
    );
  },
);

test(
  'prevents a developer from discovering resources',
  async () => {
    const response = await request(app)
      .post(discoveryUrl)
      .set('Authorization', `Bearer ${developerToken}`)
      .send(discoveryBody());

    assert.equal(response.status, 403);
    assert.equal(response.body.success, false);
  },
);

test(
  'prevents a stakeholder from discovering resources',
  async () => {
    const response = await request(app)
      .post(discoveryUrl)
      .set('Authorization', `Bearer ${stakeholderToken}`)
      .send(discoveryBody());

    assert.equal(response.status, 403);
    assert.equal(response.body.success, false);
  },
);
