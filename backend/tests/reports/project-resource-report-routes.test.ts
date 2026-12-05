import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

import app from "../../src/app.js";

import User, {
  AccountStatus,
  AvailabilityStatus,
  EmploymentStatus,
  UserRole,
} from "../../src/modules/users/models/user.model.js";

import Project, {
  ProjectPriority,
  ProjectStatus,
} from "../../src/modules/projects/models/project.model.js";

import ResourceAllocation, {
  ResourceAllocationStatus,
} from "../../src/modules/resources/models/resource-allocation.model.js";

import { generateAccessToken } from "../../src/modules/auth/services/token.service.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

const startDate = "2026-12-01";
const endDate = "2026-12-31";

let adminToken: string;
let memberDeveloperToken: string;
let nonMemberDeveloperToken: string;

let activeProject: InstanceType<typeof Project>;

const createUser = async (
  suffix: string,
  role: UserRole = UserRole.DEVELOPER,
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: "Project",
    lastName: suffix,
    email: `project-resource-route-${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `PRR-${uniqueId}`,
    designation: "Project Resource Route Test",
    role,
    departmentId: new mongoose.Types.ObjectId(),
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    availabilityStatus: AvailabilityStatus.FREE,
    weeklyCapacityHours: 40,
  });
};

const createProject = async (
  code: string,
  ownerId: mongoose.Types.ObjectId,
  memberIds: mongoose.Types.ObjectId[] = [],
) => {
  return Project.create({
    name: `Project Resource Route ${code}`,
    code,
    description: "Project resource report route integration test.",
    departmentId: new mongoose.Types.ObjectId(),
    ownerId,
    createdBy: ownerId,
    startDate: new Date("2026-01-01T00:00:00.000Z"),
    targetEndDate: new Date("2027-12-31T23:59:59.999Z"),
    status: ProjectStatus.ACTIVE,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: memberIds.map((userId) => ({
      userId,
      addedBy: ownerId,
      addedAt: new Date(),
    })),
  });
};

const authenticatedGet = (path: string, token: string) =>
  request(app).get(path).set("Authorization", `Bearer ${token}`);

const reportPath = (projectId: string) =>
  `/api/v1/reports/projects/resources?projectId=${projectId}&startDate=${startDate}&endDate=${endDate}`;

before(async () => {
  assert.ok(mongoUri, "TRAT_TEST_MONGODB_URI must be configured.");

  const parsedUri = new URL(mongoUri);

  assert.equal(
    parsedUri.pathname.slice(1),
    TEST_DATABASE,
    "Tests must only use the dedicated test database.",
  );

  assert.equal(
    parsedUri.searchParams.get("replicaSet"),
    "rs0",
    "MongoDB replica set rs0 is required.",
  );

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  const admin = await createUser("admin", UserRole.ADMIN);
  const memberDeveloper = await createUser("member", UserRole.DEVELOPER);
  const nonMemberDeveloper = await createUser("non-member", UserRole.DEVELOPER);

  adminToken = generateAccessToken(admin._id.toString());
  memberDeveloperToken = generateAccessToken(memberDeveloper._id.toString());
  nonMemberDeveloperToken = generateAccessToken(
    nonMemberDeveloper._id.toString(),
  );

  activeProject = await createProject("PRR-ACTIVE", admin._id, [
    memberDeveloper._id,
  ]);

  await createProject("PRR-PRIVATE", admin._id);

  await ResourceAllocation.create({
    userId: memberDeveloper._id,
    projectId: activeProject._id,
    allocatedHours: 20,
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: new Date("2026-12-31T23:59:59.999Z"),
    status: ResourceAllocationStatus.ACTIVE,
    createdBy: admin._id,
  });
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

test("rejects unauthenticated project resource report requests", async () => {
  const response = await request(app).get(
    reportPath(activeProject._id.toString()),
  );

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test("allows ADMIN to retrieve a project resource report", async () => {
  const response = await authenticatedGet(
    reportPath(activeProject._id.toString()),
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(
    response.body.message,
    "Project resource report retrieved successfully.",
  );

  assert.equal(response.body.data.project._id, activeProject._id.toString());
  assert.equal(response.body.data.summary.resourceCount, 1);
  assert.equal(response.body.data.summary.activeAllocationCount, 1);
  assert.equal(response.body.data.summary.totalPeakConcurrentWeeklyHours, 20);
});

test("allows a DEVELOPER who is a member of the requested project", async () => {
  const response = await authenticatedGet(
    reportPath(activeProject._id.toString()),
    memberDeveloperToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.resources.length, 1);
});

test("denies a DEVELOPER who is not a member of the requested project", async () => {
  const response = await authenticatedGet(
    reportPath(activeProject._id.toString()),
    nonMemberDeveloperToken,
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("rejects invalid project resource report query parameters", async () => {
  const response = await authenticatedGet(
    `/api/v1/reports/projects/resources?projectId=invalid&startDate=${startDate}&endDate=${endDate}`,
    adminToken,
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
  assert.equal(
    response.body.message,
    "Invalid project resource report query parameters.",
  );
});

test("returns 404 when the requested project does not exist", async () => {
  const missingProjectId = new mongoose.Types.ObjectId().toString();

  const response = await authenticatedGet(
    reportPath(missingProjectId),
    adminToken,
  );

  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
  assert.equal(response.body.message, "Project not found.");
});
