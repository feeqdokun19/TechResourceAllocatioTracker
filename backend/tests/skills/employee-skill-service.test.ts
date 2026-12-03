import test, {
  before,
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

import Skill, {
  SkillCategory,
} from '../../src/modules/skills/models/skill.model.js';

import EmployeeSkill, {
  CompetencyLevel,
  SkillVerificationDecision,
  SkillVerificationStatus,
} from '../../src/modules/skills/models/employee-skill.model.js';

import ActivityLog, {
  ActivityAction,
} from '../../src/modules/audit/models/activity-log.model.js';

import {
  createSkill,
} from '../../src/modules/skills/services/skill.service.js';

import {
  addEmployeeSkill,
  listEmployeeSkills,
  updateEmployeeSkill,
  removeEmployeeSkill,
  verifyEmployeeSkill,
} from '../../src/modules/skills/services/employee-skill.service.js';

import type {
  SkillActor,
} from '../../src/modules/skills/policies/skill.policy.js';

import type {
  VerifyEmployeeSkillInput,
} from '../../src/modules/skills/validators/employee-skill.validator.js';

const TEST_DATABASE = 'tech_resource_tracker_test';

let departmentId: mongoose.Types.ObjectId;

let superAdminId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let centralManagerId: mongoose.Types.ObjectId;
let departmentalManagerId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let secondDeveloperId: mongoose.Types.ObjectId;
let stakeholderId: mongoose.Types.ObjectId;

let skillId: mongoose.Types.ObjectId;

const createUser = async (
  overrides: Record<string, unknown> = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Test',
    lastName: 'User',
    email: `employee-skill-${uniqueId}@example.com`,
    passwordHash: 'test-password-hash',
    employeeId: `ESKILL-${uniqueId}`,
    designation: 'Software Developer',
    role: UserRole.DEVELOPER,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId,
    weeklyCapacityHours: 40,
    ...overrides,
  });
};

const createActor = async (
  userId: mongoose.Types.ObjectId,
): Promise<SkillActor> => {
  const user = await User.findById(userId);

  assert.ok(user);

  return {
    id: user._id.toString(),
    role: user.role,
    departmentId: user.departmentId?.toString() ?? null,
    managerScope: user.managerScope,
  };
};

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
    Skill.init(),
    EmployeeSkill.init(),
    ActivityLog.init(),
  ]);

  const department = await Department.create({
    name: 'Engineering',
    code: 'ENG',
    status: DepartmentStatus.ACTIVE,
  });

  departmentId = department._id;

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

  const developer = await createUser();

  const secondDeveloper = await createUser();

  const stakeholder = await createUser({
    role: UserRole.STAKEHOLDER,
  });

  superAdminId = superAdmin._id;
  adminId = admin._id;
  centralManagerId = centralManager._id;
  departmentalManagerId = departmentalManager._id;
  developerId = developer._id;
  secondDeveloperId = secondDeveloper._id;
  stakeholderId = stakeholder._id;

  const skillActor = await createActor(superAdminId);

  const skill = await createSkill(skillActor, {
    name: 'TypeScript',
    category: SkillCategory.PROGRAMMING_LANGUAGE,
  });

  skillId = skill._id;
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('adds an employee skill with PENDING verification and records audit', async () => {
  const actor = await createActor(developerId);

  const employeeSkill = await addEmployeeSkill(
    actor,
    developerId.toString(),
    skillId.toString(),
    {
      competencyLevel: CompetencyLevel.INTERMEDIATE,
      notes: 'Currently using TypeScript at work.',
    },
  );

  assert.equal(
    employeeSkill.verificationStatus,
    SkillVerificationStatus.PENDING,
  );

  assert.equal(
    employeeSkill.competencyLevel,
    CompetencyLevel.INTERMEDIATE,
  );

  assert.equal(employeeSkill.verificationHistory.length, 0);

  const audit = await ActivityLog.findOne({
    action: ActivityAction.EMPLOYEE_SKILL_ADDED,
    resourceId: employeeSkill._id,
  });

  assert.ok(audit);
  assert.equal(audit.actorId.toString(), developerId.toString());
});

test('lists an employee skills and populates catalogue details', async () => {
  const actor = await createActor(developerId);

  const skills = await listEmployeeSkills(
    actor,
    developerId.toString(),
  );

  assert.equal(skills.length, 1);

  const firstSkill = skills[0] as {
    skillId: {
      name: string;
    };
  };

  assert.equal(firstSkill.skillId.name, 'TypeScript');
});

test('rejects adding the same skill twice to an employee', async () => {
  const actor = await createActor(developerId);

  await assert.rejects(
    addEmployeeSkill(
      actor,
      developerId.toString(),
      skillId.toString(),
      {
        competencyLevel: CompetencyLevel.ADVANCED,
      },
    ),
    /already has this skill/i,
  );
});

test('allows ADMIN to add a skill to another employee', async () => {
  const actor = await createActor(adminId);
  const employee = await createUser();

  const employeeSkill = await addEmployeeSkill(
    actor,
    secondDeveloperId.toString(),
    skillId.toString(),
    {
      competencyLevel: CompetencyLevel.EXPERT,
    },
  );

  assert.equal(
    employeeSkill.competencyLevel,
    CompetencyLevel.EXPERT,
  );
});

test('rejects DEVELOPER from managing another employee skills', async () => {
  const actor = await createActor(secondDeveloperId);

  await assert.rejects(
    addEmployeeSkill(
      actor,
      developerId.toString(),
      skillId.toString(),
      {
        competencyLevel: CompetencyLevel.BEGINNER,
      },
    ),
    /only access and manage your own skills/i,
  );
});

test('rejects STAKEHOLDER from managing employee skills', async () => {
  const actor = await createActor(stakeholderId);

  await assert.rejects(
    addEmployeeSkill(
      actor,
      developerId.toString(),
      skillId.toString(),
      {
        competencyLevel: CompetencyLevel.BEGINNER,
      },
    ),
    /not authorized/i,
  );
});

test('resets verification to PENDING when competency level changes', async () => {
  const actor = await createActor(adminId);
  const employee = await createUser();

  const employeeSkill = await addEmployeeSkill(
    actor,
    employee._id.toString(),
    skillId.toString(),
    {
      competencyLevel: CompetencyLevel.INTERMEDIATE,
    },
  );

  const verified = await verifyEmployeeSkill(
    actor,
    employee._id.toString(),
    employeeSkill._id.toString(),
    {
      decision: SkillVerificationDecision.VERIFIED,
      note: 'Competency confirmed.',
    },
  );

  assert.equal(
    verified.verificationStatus,
    SkillVerificationStatus.VERIFIED,
  );

  const updated = await updateEmployeeSkill(
    actor,
    employee._id.toString(),
    employeeSkill._id.toString(),
    {
      competencyLevel: CompetencyLevel.ADVANCED,
    },
  );

  assert.equal(
    updated.competencyLevel,
    CompetencyLevel.ADVANCED,
  );

  assert.equal(
    updated.verificationStatus,
    SkillVerificationStatus.PENDING,
  );

  assert.equal(updated.verifiedBy, null);
  assert.equal(updated.verifiedAt, null);
  assert.equal(updated.verificationHistory.length, 1);
});

test('preserves verification when only employee skill notes change', async () => {
  const actor = await createActor(adminId);
  const employee = await createUser();


  const employeeSkill = await addEmployeeSkill(
    actor,
    employee._id.toString(),
    skillId.toString(),
    {
      competencyLevel: CompetencyLevel.EXPERT,
    },
  );

  await verifyEmployeeSkill(
    actor,
    employee._id.toString(),
    employeeSkill._id.toString(),
    {
      decision: SkillVerificationDecision.VERIFIED,
      note: 'Confirmed.',
    },
  );

  const updated = await updateEmployeeSkill(
    actor,
    employee._id.toString(),
    employeeSkill._id.toString(),
    {
      notes: 'Updated employee notes.',
    },
  );

  assert.equal(
    updated.verificationStatus,
    SkillVerificationStatus.VERIFIED,
  );

  assert.equal(updated.verificationHistory.length, 1);
  assert.equal(updated.notes, 'Updated employee notes.');
});
test('soft-removes an employee skill and preserves its database record', async () => {
  const actor = await createActor(adminId);
  const employee = await createUser();

  const employeeSkill = await addEmployeeSkill(
    actor,
    employee._id.toString(),
    skillId.toString(),
    {
      competencyLevel: CompetencyLevel.INTERMEDIATE,
    },
  );

  await removeEmployeeSkill(
    actor,
    employee._id.toString(),
    employeeSkill._id.toString(),
  );

  const removed = await EmployeeSkill.findById(employeeSkill._id);

  assert.ok(removed);
  assert.ok(removed.removedAt);
  assert.ok(removed.removedBy);

  const activeSkills = await listEmployeeSkills(
    actor,
    employee._id.toString(),
  );

  assert.equal(activeSkills.length, 0);

  const audit = await ActivityLog.findOne({
    action: ActivityAction.EMPLOYEE_SKILL_REMOVED,
    resourceId: employeeSkill._id,
  });

  assert.ok(audit);
});

test('restores a soft-removed employee skill and records restoration in audit metadata', async () => {
  const actor = await createActor(adminId);
  const employee = await createUser();

  const employeeSkill = await addEmployeeSkill(
    actor,
    employee._id.toString(),
    skillId.toString(),
    {
      competencyLevel: CompetencyLevel.INTERMEDIATE,
    },
  );

  const verified = await verifyEmployeeSkill(
    actor,
    employee._id.toString(),
    employeeSkill._id.toString(),
    {
      decision: SkillVerificationDecision.VERIFIED,
      note: 'Initially verified.',
    },
  );

  const historyCount = verified.verificationHistory.length;

  await removeEmployeeSkill(
    actor,
    employee._id.toString(),
    employeeSkill._id.toString(),
  );

  const restored = await addEmployeeSkill(
    actor,
    employee._id.toString(),
    skillId.toString(),
    {
      competencyLevel: CompetencyLevel.ADVANCED,
      notes: 'Restored employee skill.',
    },
  );

  assert.equal(restored._id.toString(), employeeSkill._id.toString());
  assert.equal(
    restored.verificationStatus,
    SkillVerificationStatus.PENDING,
  );
  assert.equal(restored.competencyLevel, CompetencyLevel.ADVANCED);
  assert.equal(restored.notes, 'Restored employee skill.');
  assert.equal(restored.removedAt, null);
  assert.equal(restored.removedBy, null);
  assert.equal(restored.verificationHistory.length, historyCount);

  const audit = await ActivityLog.findOne({
    action: ActivityAction.EMPLOYEE_SKILL_ADDED,
    resourceId: employeeSkill._id,
  }).sort({ createdAt: -1 });

  assert.ok(audit);
  assert.equal(audit.metadata?.restored, true);
});

test('records successive verification decisions in history', async () => {
  const actor = await createActor(adminId);
  const employee = await createUser();

  const employeeSkill = await addEmployeeSkill(
    actor,
    employee._id.toString(),
    skillId.toString(),
    {
      competencyLevel: CompetencyLevel.ADVANCED,
    },
  );

  const verified = await verifyEmployeeSkill(
    actor,
    employee._id.toString(),
    employeeSkill._id.toString(),
    {
      decision: SkillVerificationDecision.REJECTED,
      note: 'More practical evidence is required.',
    },
  );

  const reverified = await verifyEmployeeSkill(
    actor,
    employee._id.toString(),
    employeeSkill._id.toString(),
    {
      decision: SkillVerificationDecision.VERIFIED,
      note: 'Practical competency confirmed.',
    },
  );
  assert.equal(reverified.verificationStatus, SkillVerificationStatus.VERIFIED);
  assert.equal(reverified.verificationHistory.length, 2);

  assert.equal(
    verified.verificationHistory[0].decision,
    SkillVerificationDecision.REJECTED,
  );
  assert.equal(
    verified.verificationHistory[0].note,
    'More practical evidence is required.',
  );

  assert.equal(
    reverified.verificationHistory[1].decision,
    SkillVerificationDecision.VERIFIED,
  );
  assert.equal(
    reverified.verificationHistory[1].note,
    'Practical competency confirmed.',
  );

  assert.equal(
    reverified.verificationHistory[1].reviewedBy.toString(),
    adminId.toString(),
  );

  assert.equal(
    reverified.verificationHistory[1].competencyLevel,
    CompetencyLevel.ADVANCED,
  );
});
