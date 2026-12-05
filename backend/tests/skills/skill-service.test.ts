import test, { before, after } from "node:test";

import assert from "node:assert/strict";
import mongoose from "mongoose";

import User, {
  UserRole,
  AccountStatus,
  EmploymentStatus,
  ManagerScope,
} from "../../src/modules/users/models/user.model.js";

import Department, {
  DepartmentStatus,
} from "../../src/modules/departments/models/department.model.js";

import Skill, {
  SkillCategory,
  SkillStatus,
} from "../../src/modules/skills/models/skill.model.js";

import ActivityLog, {
  ActivityAction,
} from "../../src/modules/audit/models/activity-log.model.js";

import {
  createSkill,
  listSkills,
  getSkillById,
  updateSkill,
} from "../../src/modules/skills/services/skill.service.js";

import type { SkillActor } from "../../src/modules/skills/policies/skill.policy.js";

const TEST_DATABASE = "tech_resource_tracker_test";

let departmentId: mongoose.Types.ObjectId;

let superAdminId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let centralManagerId: mongoose.Types.ObjectId;
let departmentalManagerId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let stakeholderId: mongoose.Types.ObjectId;

const createUser = async (overrides: Record<string, unknown> = {}) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: "Test",
    lastName: "User",
    email: `skill-${uniqueId}@example.com`,
    passwordHash: "test-password-hash",
    employeeId: `SKILL-${uniqueId}`,
    designation: "Software Developer",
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

  assert.ok(uri, "TRAT_TEST_MONGODB_URI must be configured.");

  const parsedUri = new URL(uri);

  assert.equal(
    parsedUri.pathname.replace("/", ""),
    TEST_DATABASE,
    "Tests must use the dedicated test database.",
  );

  assert.equal(
    parsedUri.searchParams.get("replicaSet"),
    "rs0",
    "Tests require the rs0 replica set.",
  );

  await mongoose.connect(uri);

  await mongoose.connection.dropDatabase();

  await Promise.all([
    User.init(),
    Department.init(),
    Skill.init(),
    ActivityLog.init(),
  ]);

  const department = await Department.create({
    name: "Engineering",
    code: "ENG",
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
  developerId = developer._id;
  stakeholderId = stakeholder._id;
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("creates a catalogue skill and records an audit event", async () => {
  const actor = await createActor(superAdminId);

  const skill = await createSkill(actor, {
    name: "TypeScript",
    category: SkillCategory.PROGRAMMING_LANGUAGE,
    description: "Typed JavaScript programming language",
  });

  assert.equal(skill.name, "TypeScript");
  assert.equal(skill.normalizedName, "typescript");
  assert.equal(skill.status, SkillStatus.ACTIVE);

  const audit = await ActivityLog.findOne({
    action: ActivityAction.SKILL_CREATED,
    resourceId: skill._id,
  });

  assert.ok(audit);
  assert.equal(audit.actorId.toString(), superAdminId.toString());
  assert.equal(audit.resourceType, "SKILL");
});

test("rejects duplicate skill names regardless of letter case", async () => {
  const actor = await createActor(adminId);

  await createSkill(actor, {
    name: "Node.js",
    category: SkillCategory.FRAMEWORK,
  });

  await assert.rejects(
    createSkill(actor, {
      name: "NODE.JS",
      category: SkillCategory.FRAMEWORK,
    }),
    /already exists/,
  );
});

test("allows CENTRAL RESOURCE_MANAGER to create catalogue skills", async () => {
  const actor = await createActor(centralManagerId);

  const skill = await createSkill(actor, {
    name: "Docker",
    category: SkillCategory.DEVOPS,
  });

  assert.equal(skill.name, "Docker");
});

test("rejects DEPARTMENTAL RESOURCE_MANAGER from managing catalogue", async () => {
  const actor = await createActor(departmentalManagerId);

  await assert.rejects(
    createSkill(actor, {
      name: "Kubernetes",
      category: SkillCategory.DEVOPS,
    }),
    /not authorized to manage the skill catalogue/i,
  );
});

test("rejects DEVELOPER from creating catalogue skills", async () => {
  const actor = await createActor(developerId);

  await assert.rejects(
    createSkill(actor, {
      name: "React",
      category: SkillCategory.FRAMEWORK,
    }),
    /not authorized to manage the skill catalogue/i,
  );
});

test("rejects STAKEHOLDER from creating catalogue skills", async () => {
  const actor = await createActor(stakeholderId);

  await assert.rejects(
    createSkill(actor, {
      name: "Figma",
      category: SkillCategory.DESIGN,
    }),
    /not authorized to manage the skill catalogue/i,
  );
});

test("updates a skill and recalculates its normalized name", async () => {
  const actor = await createActor(superAdminId);

  const skill = await createSkill(actor, {
    name: "JavaScript",
    category: SkillCategory.PROGRAMMING_LANGUAGE,
  });

  const updated = await updateSkill(actor, skill._id.toString(), {
    name: "  TypeScript Advanced  ",
    category: SkillCategory.PROGRAMMING_LANGUAGE,
  });

  assert.equal(updated.name, "TypeScript Advanced");
  assert.equal(updated.normalizedName, "typescript advanced");
  assert.equal(updated.updatedBy?.toString(), superAdminId.toString());
});

test("rejects renaming a skill to an existing skill name", async () => {
  const actor = await createActor(adminId);

  await createSkill(actor, {
    name: "Python",
    category: SkillCategory.PROGRAMMING_LANGUAGE,
  });

  const secondSkill = await createSkill(actor, {
    name: "Go",
    category: SkillCategory.PROGRAMMING_LANGUAGE,
  });

  await assert.rejects(
    updateSkill(actor, secondSkill._id.toString(), { name: "PYTHON" }),
    /already exists/,
  );
});

test("records an audit event when a skill is updated", async () => {
  const actor = await createActor(superAdminId);

  const skill = await createSkill(actor, {
    name: "MongoDB",
    category: SkillCategory.DATABASE,
  });

  await updateSkill(actor, skill._id.toString(), {
    description: "Document-oriented database",
  });

  const audit = await ActivityLog.findOne({
    action: ActivityAction.SKILL_UPDATED,
    resourceId: skill._id,
  });

  assert.ok(audit);
  assert.equal(audit.actorId.toString(), superAdminId.toString());
});

test("lists active skills by default and supports searching", async () => {
  const actor = await createActor(superAdminId);

  await createSkill(actor, {
    name: "Amazon Web Services",
    category: SkillCategory.CLOUD,
  });

  await createSkill(actor, {
    name: "AWS DevOps",
    category: SkillCategory.DEVOPS,
  });

  const inactive = await createSkill(actor, {
    name: "Legacy Platform",
    category: SkillCategory.TOOL,
  });

  await updateSkill(actor, inactive._id.toString(), {
    status: SkillStatus.INACTIVE,
  });

  const activeSkills = await listSkills();

  assert.ok(activeSkills.every((skill) => skill.status === SkillStatus.ACTIVE));

  const searchResults = await listSkills({
    search: "amazon",
  });

  assert.equal(searchResults.length, 1);
  assert.equal(searchResults[0]?.name, "Amazon Web Services");
});

test("retrieves a catalogue skill by ID", async () => {
  const actor = await createActor(superAdminId);

  const created = await createSkill(actor, {
    name: "PostgreSQL",
    category: SkillCategory.DATABASE,
  });

  const retrieved = await getSkillById(created._id.toString());

  assert.equal(retrieved.name, "PostgreSQL");
});

test("rejects invalid skill IDs", async () => {
  await assert.rejects(getSkillById("invalid-id"), /Invalid skill ID/);
});

test("rejects requests for missing skills", async () => {
  const missingId = new mongoose.Types.ObjectId().toString();

  await assert.rejects(getSkillById(missingId), /Skill not found/);
});

test("rejects DEVELOPER from listing inactive catalogue skills", async () => {
  const actor = await createActor(developerId);

  await assert.rejects(
    listSkills({ status: SkillStatus.INACTIVE }, actor),
    /not authorized to manage the skill catalogue/i,
  );
});

test("rejects DEVELOPER from retrieving an inactive skill", async () => {
  const adminActor = await createActor(superAdminId);

  const inactiveSkill = await createSkill(adminActor, {
    name: "Archived Testing Tool",
    category: SkillCategory.TESTING,
  });

  await updateSkill(adminActor, inactiveSkill._id.toString(), {
    status: SkillStatus.INACTIVE,
  });

  const developerActor = await createActor(developerId);

  await assert.rejects(
    getSkillById(inactiveSkill._id.toString(), developerActor),
    /not authorized to manage the skill catalogue/i,
  );
});

test("allows SUPER_ADMIN to list and retrieve inactive skills", async () => {
  const actor = await createActor(superAdminId);

  const inactiveSkill = await createSkill(actor, {
    name: "Archived Cloud Platform",
    category: SkillCategory.CLOUD,
  });

  await updateSkill(actor, inactiveSkill._id.toString(), {
    status: SkillStatus.INACTIVE,
  });

  const listedSkills = await listSkills(
    { status: SkillStatus.INACTIVE },
    actor,
  );

  assert.ok(
    listedSkills.some(
      (skill) => skill._id.toString() === inactiveSkill._id.toString(),
    ),
  );

  const retrievedSkill = await getSkillById(
    inactiveSkill._id.toString(),
    actor,
  );

  assert.equal(retrievedSkill.status, SkillStatus.INACTIVE);
});

test("rejects inactive catalogue actors from creating skills", async () => {
  const inactiveAdmin = await createUser({
    role: UserRole.ADMIN,
    departmentId: null,
    accountStatus: AccountStatus.SUSPENDED,
  });

  const actor = await createActor(inactiveAdmin._id);

  await assert.rejects(
    createSkill(actor, {
      name: "Inactive Admin Skill",
      category: SkillCategory.TOOL,
    }),
    /account and employment must be active/i,
  );
});

test("rejects inactive catalogue actors from updating skills", async () => {
  const actor = await createActor(superAdminId);

  const skill = await createSkill(actor, {
    name: "Inactive Actor Update Test",
    category: SkillCategory.TOOL,
  });

  const inactiveAdmin = await createUser({
    role: UserRole.ADMIN,
    departmentId: null,
    employmentStatus: EmploymentStatus.INACTIVE,
  });

  const inactiveActor = await createActor(inactiveAdmin._id);

  await assert.rejects(
    updateSkill(inactiveActor, skill._id.toString(), {
      description: "This update must be rejected.",
    }),
    /account and employment must be active/i,
  );
});
