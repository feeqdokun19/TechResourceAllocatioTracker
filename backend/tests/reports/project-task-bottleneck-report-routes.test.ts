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

import Task, { TaskStatus } from "../../src/modules/tasks/models/task.model.js";

import TaskAssignment, {
  TaskAssignmentStatus,
} from "../../src/modules/tasks/models/task-assignment.model.js";

import TaskAssignmentSubmission, {
  SubmissionReviewStatus,
} from "../../src/modules/tasks/models/task-assignment-submission.model.js";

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
    firstName: "Bottleneck",
    lastName: suffix,
    email: `bottleneck-route-${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `BTR-${uniqueId}`,
    designation: "Bottleneck Route Test",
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
    name: `Bottleneck Route ${code}`,
    code,
    description: "Project task bottleneck route integration test.",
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
  `/api/v1/reports/tasks/bottlenecks?projectId=${projectId}`;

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
  const memberDeveloper = await createUser("member");
  const nonMemberDeveloper = await createUser("non-member");

  adminToken = generateAccessToken(admin._id.toString());
  memberDeveloperToken = generateAccessToken(memberDeveloper._id.toString());
  nonMemberDeveloperToken = generateAccessToken(
    nonMemberDeveloper._id.toString(),
  );

  activeProject = await createProject("BTR-ACTIVE", admin._id, [
    memberDeveloper._id,
  ]);

  await createProject("BTR-PRIVATE", admin._id);

  const blockedTask = await Task.create({
    projectId: activeProject._id,
    title: "Route bottleneck blocked task",
    createdBy: admin._id,
    status: TaskStatus.BLOCKED,
  });

  const assignment = await TaskAssignment.create({
    taskId: blockedTask._id,
    userId: memberDeveloper._id,
    assignedBy: admin._id,
    status: TaskAssignmentStatus.BLOCKED,
    actualHours: 0,
    assignedAt: new Date(),
    unassignedAt: null,
  });

  const pendingTask = await Task.create({
    projectId: activeProject._id,
    title: "Route bottleneck pending review task",
    createdBy: admin._id,
    status: TaskStatus.AWAITING_APPROVAL,
  });

  const submittedAssignment = await TaskAssignment.create({
    taskId: pendingTask._id,
    userId: memberDeveloper._id,
    assignedBy: admin._id,
    status: TaskAssignmentStatus.SUBMITTED,
    actualHours: 0,
    assignedAt: new Date(),
    submittedAt: new Date(),
    unassignedAt: null,
  });

  await TaskAssignmentSubmission.create({
    assignmentId: submittedAssignment._id,
    submittedBy: memberDeveloper._id,
    completionNote: "Test submission note.",
    evidenceLinks: ["https://example.com/test-evidence"],
    submittedAt: new Date(),
    reviewStatus: SubmissionReviewStatus.PENDING,
  });

  await Task.create({
    projectId: activeProject._id,
    title: "Route bottleneck normal task",
    createdBy: admin._id,
    status: TaskStatus.TODO,
  });

  // Keep the blocked assignment referenced so the fixture creation
  // explicitly verifies that its task has an active assignment.
  assert.equal(assignment.unassignedAt, null);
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

test("rejects unauthenticated project task bottleneck requests", async () => {
  const response = await request(app).get(
    reportPath(activeProject._id.toString()),
  );

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test("allows ADMIN to retrieve a project task bottleneck report", async () => {
  const response = await authenticatedGet(
    reportPath(activeProject._id.toString()),
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(
    response.body.message,
    "Project task bottleneck report retrieved successfully.",
  );

  assert.equal(response.body.data.project._id, activeProject._id.toString());

  assert.equal(response.body.data.summary.affectedTaskCount, 2);
  assert.equal(response.body.data.summary.blockedTaskCount, 1);
  assert.equal(response.body.data.summary.awaitingApprovalTaskCount, 1);
  assert.equal(response.body.data.summary.blockedAssignmentCount, 1);
  assert.equal(response.body.data.summary.pendingSubmissionReviewCount, 1);

  assert.equal(response.body.data.pagination.totalItems, 2);
  assert.equal(response.body.data.tasks.length, 2);
});

test("allows a DEVELOPER who is a member of the requested project", async () => {
  const response = await authenticatedGet(
    reportPath(activeProject._id.toString()),
    memberDeveloperToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.summary.affectedTaskCount, 2);
});

test("denies a DEVELOPER who is not a member of the requested project", async () => {
  const response = await authenticatedGet(
    reportPath(activeProject._id.toString()),
    nonMemberDeveloperToken,
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("rejects invalid project bottleneck query parameters", async () => {
  const response = await authenticatedGet(
    "/api/v1/reports/tasks/bottlenecks?projectId=invalid",
    adminToken,
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
  assert.equal(
    response.body.message,
    "Invalid project task bottleneck report query parameters.",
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
