import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

import app from "../../src/app.js";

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
} from "../../src/modules/skills/models/skill.model.js";

import EmployeeSkill, {
  CompetencyLevel,
  SkillVerificationStatus,
} from "../../src/modules/skills/models/employee-skill.model.js";

import ActivityLog from "../../src/modules/audit/models/activity-log.model.js";

import { generateAccessToken } from "../../src/modules/auth/services/token.service.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let departmentId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let secondDeveloperId: mongoose.Types.ObjectId;
let stakeholderId: mongoose.Types.ObjectId;
let skillId: mongoose.Types.ObjectId;

let adminToken: string;
let developerToken: string;
let secondDeveloperToken: string;
let stakeholderToken: string;

let sequence = 0;

const createUser = async (role: UserRole = UserRole.DEVELOPER) => {
  sequence += 1;
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: "Skills",
    lastName: "Route Test",
    email: `skills-route-${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `SKILLS-ROUTE-${uniqueId}`,
    designation: "Skills Route Test",
    role,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId:
      role === UserRole.ADMIN || role === UserRole.STAKEHOLDER
        ? null
        : departmentId,
    ...(role === UserRole.RESOURCE_MANAGER
      ? { managerScope: ManagerScope.CENTRAL }
      : {}),
  });
};

const employeeSkillsUrl = (userId: mongoose.Types.ObjectId) =>
  `/api/v1/skills/employees/${userId}/skills`;

before(async () => {
  assert.ok(mongoUri, "TRAT_TEST_MONGODB_URI must be configured.");

  const parsedUri = new URL(mongoUri);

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

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  await Promise.all([
    User.init(),
    Department.init(),
    Skill.init(),
    EmployeeSkill.init(),
    ActivityLog.init(),
  ]);

  const department = await Department.create({
    name: "Skills Route Engineering",
    code: "SKR",
    status: DepartmentStatus.ACTIVE,
  });

  departmentId = department._id;

  const admin = await createUser(UserRole.ADMIN);
  const developer = await createUser();
  const secondDeveloper = await createUser();
  const stakeholder = await createUser(UserRole.STAKEHOLDER);

  adminId = admin._id;
  developerId = developer._id;
  secondDeveloperId = secondDeveloper._id;
  stakeholderId = stakeholder._id;

  adminToken = generateAccessToken(adminId.toString());
  developerToken = generateAccessToken(developerId.toString());
  secondDeveloperToken = generateAccessToken(secondDeveloperId.toString());
  stakeholderToken = generateAccessToken(stakeholderId.toString());

  const skill = await Skill.create({
    name: "Route Testing TypeScript",
    normalizedName: "route testing typescript",
    category: SkillCategory.PROGRAMMING_LANGUAGE,
    createdBy: adminId,
  });

  skillId = skill._id;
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

test("rejects unauthenticated employee skill requests", async () => {
  const response = await request(app).get(employeeSkillsUrl(developerId));

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test("rejects invalid employee and skill URL IDs", async () => {
  const response = await request(app)
    .post("/api/v1/skills/employees/invalid-id/skills/invalid-id")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      competencyLevel: CompetencyLevel.INTERMEDIATE,
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test("rejects invalid employee skill request bodies", async () => {
  const response = await request(app)
    .post(`${employeeSkillsUrl(developerId)}/${skillId}`)
    .set("Authorization", `Bearer ${developerToken}`)
    .send({
      competencyLevel: "MASTER",
      unexpectedField: true,
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test("allows a developer to add their own skill through the API", async () => {
  const response = await request(app)
    .post(`${employeeSkillsUrl(developerId)}/${skillId}`)
    .set("Authorization", `Bearer ${developerToken}`)
    .send({
      competencyLevel: CompetencyLevel.INTERMEDIATE,
      notes: "Added through the API.",
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.success, true);
  assert.equal(
    response.body.data.verificationStatus,
    SkillVerificationStatus.PENDING,
  );
  assert.equal(
    response.body.data.competencyLevel,
    CompetencyLevel.INTERMEDIATE,
  );
});

test("rejects duplicate employee skill assignments through the API", async () => {
  const response = await request(app)
    .post(`${employeeSkillsUrl(developerId)}/${skillId}`)
    .set("Authorization", `Bearer ${developerToken}`)
    .send({
      competencyLevel: CompetencyLevel.BEGINNER,
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.success, false);
});

test("allows an employee to list their skills through the API", async () => {
  const response = await request(app)
    .get(employeeSkillsUrl(developerId))
    .set("Authorization", `Bearer ${developerToken}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.length, 1);
  assert.equal(response.body.data[0].skillId.name, "Route Testing TypeScript");
});

test("prevents a developer from managing another employee skills", async () => {
  const response = await request(app)
    .get(employeeSkillsUrl(secondDeveloperId))
    .set("Authorization", `Bearer ${developerToken}`);

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("prevents a stakeholder from accessing employee skills", async () => {
  const response = await request(app)
    .get(employeeSkillsUrl(developerId))
    .set("Authorization", `Bearer ${stakeholderToken}`);

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("allows an admin to add a skill to another employee", async () => {
  const response = await request(app)
    .post(`${employeeSkillsUrl(secondDeveloperId)}/${skillId}`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      competencyLevel: CompetencyLevel.ADVANCED,
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.success, true);
});

test("updates an employee skill through the API", async () => {
  const employeeSkill = await EmployeeSkill.findOne({
    userId: developerId,
    skillId,
    removedAt: null,
  });

  assert.ok(employeeSkill);

  const response = await request(app)
    .patch(`${employeeSkillsUrl(developerId)}/${employeeSkill._id}`)
    .set("Authorization", `Bearer ${developerToken}`)
    .send({
      competencyLevel: CompetencyLevel.ADVANCED,
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.competencyLevel, CompetencyLevel.ADVANCED);
  assert.equal(
    response.body.data.verificationStatus,
    SkillVerificationStatus.PENDING,
  );
});

test("allows an admin to verify an employee skill through the API", async () => {
  const employeeSkill = await EmployeeSkill.findOne({
    userId: developerId,
    skillId,
    removedAt: null,
  });

  assert.ok(employeeSkill);

  const response = await request(app)
    .patch(`${employeeSkillsUrl(developerId)}/${employeeSkill._id}/verify`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      decision: "VERIFIED",
      note: "Competency confirmed.",
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(
    response.body.data.verificationStatus,
    SkillVerificationStatus.VERIFIED,
  );
  assert.equal(response.body.data.verificationHistory.length, 1);
});

test("prevents an employee from verifying their own skill", async () => {
  const employeeSkill = await EmployeeSkill.findOne({
    userId: developerId,
    skillId,
    removedAt: null,
  });

  assert.ok(employeeSkill);

  const response = await request(app)
    .patch(`${employeeSkillsUrl(developerId)}/${employeeSkill._id}/verify`)
    .set("Authorization", `Bearer ${developerToken}`)
    .send({
      decision: "VERIFIED",
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("removes an employee skill through the API while preserving its record", async () => {
  const employeeSkill = await EmployeeSkill.findOne({
    userId: developerId,
    skillId,
    removedAt: null,
  });

  assert.ok(employeeSkill);

  const response = await request(app)
    .delete(`${employeeSkillsUrl(developerId)}/${employeeSkill._id}`)
    .set("Authorization", `Bearer ${developerToken}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.ok(response.body.data.removedAt);

  const stored = await EmployeeSkill.findById(employeeSkill._id);

  assert.ok(stored);
  assert.ok(stored.removedAt);

  const listResponse = await request(app)
    .get(employeeSkillsUrl(developerId))
    .set("Authorization", `Bearer ${developerToken}`);

  assert.equal(listResponse.status, 200);
  assert.equal(listResponse.body.data.length, 0);
});

test("returns 409 when managing skills for an inactive employee", async () => {
  const inactiveEmployee = await createUser();

  inactiveEmployee.accountStatus = AccountStatus.SUSPENDED;
  await inactiveEmployee.save();

  const response = await request(app)
    .post(`${employeeSkillsUrl(inactiveEmployee._id)}/${skillId}`)
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      competencyLevel: CompetencyLevel.INTERMEDIATE,
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.success, false);
});
