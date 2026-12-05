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

import Task, {
  TaskPriority,
  TaskStatus,
} from "../../src/modules/tasks/models/task.model.js";

import { generateAccessToken } from "../../src/modules/auth/services/token.service.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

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
    firstName: "Task Summary",
    lastName: suffix,
    email: `task-summary-route-${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `TSR-${uniqueId}`,
    designation: "Task Summary Route Test",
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
    name: `Task Summary Route ${code}`,
    code,
    description: "Project task summary route integration test.",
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
  `/api/v1/reports/projects/tasks?projectId=${projectId}`;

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

  activeProject = await createProject("TSR-ACTIVE", admin._id, [
    memberDeveloper._id,
  ]);

  await createProject("TSR-PRIVATE", admin._id);

  await Task.create([
    {
      projectId: activeProject._id,
      title: "Route summary TODO task",
      createdBy: admin._id,
      status: TaskStatus.TODO,
      priority: TaskPriority.HIGH,
    },
    {
      projectId: activeProject._id,
      title: "Route summary DONE task",
      createdBy: admin._id,
      status: TaskStatus.DONE,
      priority: TaskPriority.CRITICAL,
    },
  ]);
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

test("rejects unauthenticated project task summary requests", async () => {
  const response = await request(app).get(
    reportPath(activeProject._id.toString()),
  );

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test("allows ADMIN to retrieve a project task summary", async () => {
  const response = await authenticatedGet(
    reportPath(activeProject._id.toString()),
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(
    response.body.message,
    "Project task summary report retrieved successfully.",
  );

  assert.equal(response.body.data.project._id, activeProject._id.toString());

  assert.equal(response.body.data.summary.totalTasks, 2);
  assert.equal(response.body.data.summary.tasksByStatus.TODO, 1);
  assert.equal(response.body.data.summary.tasksByStatus.DONE, 1);
  assert.equal(response.body.data.summary.tasksByPriority.HIGH, 1);
  assert.equal(response.body.data.summary.tasksByPriority.CRITICAL, 1);
  assert.equal(response.body.data.summary.completionPercentage, 50);
});

test("allows a DEVELOPER who is a member of the requested project", async () => {
  const response = await authenticatedGet(
    reportPath(activeProject._id.toString()),
    memberDeveloperToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.summary.totalTasks, 2);
});

test("denies a DEVELOPER who is not a member of the requested project", async () => {
  const response = await authenticatedGet(
    reportPath(activeProject._id.toString()),
    nonMemberDeveloperToken,
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("rejects invalid project task summary query parameters", async () => {
  const response = await authenticatedGet(
    "/api/v1/reports/projects/tasks?projectId=invalid",
    adminToken,
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
  assert.equal(
    response.body.message,
    "Invalid project task summary report query parameters.",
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
