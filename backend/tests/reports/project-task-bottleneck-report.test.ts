import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import User, {
  AccountStatus,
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

import TaskAssignment, {
  TaskAssignmentStatus,
} from "../../src/modules/tasks/models/task-assignment.model.js";

import TaskAssignmentSubmission, {
  SubmissionReviewStatus,
} from "../../src/modules/tasks/models/task-assignment-submission.model.js";

import { getProjectTaskBottleneckReport } from "../../src/modules/reports/services/project-task-bottleneck-report.service.js";

import {
  ReportNotFoundError,
  type ReportActor,
} from "../../src/modules/reports/policies/report-access.policy.js";

import { projectTaskBottleneckReportSchema } from "../../src/modules/reports/validators/report.validator.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let admin: InstanceType<typeof User>;
let developer: InstanceType<typeof User>;
let activeProject: InstanceType<typeof Project>;
let emptyProject: InstanceType<typeof Project>;

const createUser = async (role: UserRole, prefix: string) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: prefix,
    lastName: "Tester",
    email: `${prefix.toLowerCase()}-${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `${prefix.slice(0, 3).toUpperCase()}-${uniqueId}`,
    designation: `${prefix} Test User`,
    role,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });
};

const createProject = async (
  code: string,
  ownerId: mongoose.Types.ObjectId,
) => {
  return Project.create({
    name: `Bottleneck ${code}`,
    code,
    description: "Project task bottleneck integration test.",
    departmentId: new mongoose.Types.ObjectId(),
    ownerId,
    createdBy: ownerId,
    startDate: new Date("2026-01-01T00:00:00.000Z"),
    targetEndDate: new Date("2027-12-31T23:59:59.999Z"),
    status: ProjectStatus.ACTIVE,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: [],
  });
};

const createTask = async (
  projectId: mongoose.Types.ObjectId,
  title: string,
  options: {
    status?: TaskStatus;
    priority?: TaskPriority;
    dueDate?: Date | null;
    parentTaskId?: mongoose.Types.ObjectId | null;
  } = {},
) => {
  return Task.create({
    projectId,
    title,
    createdBy: admin._id,
    status: options.status ?? TaskStatus.TODO,
    priority: options.priority ?? TaskPriority.MEDIUM,
    dueDate: options.dueDate ?? null,
    parentTaskId: options.parentTaskId ?? null,
  });
};

const createAssignment = async (
  taskId: mongoose.Types.ObjectId,
  options: {
    status: TaskAssignmentStatus;
    unassignedAt?: Date | null;
  },
) => {
  return TaskAssignment.create({
    taskId,
    userId: developer._id,
    assignedBy: admin._id,
    status: options.status,
    actualHours: 0,
    assignedAt: new Date("2026-12-01T10:00:00.000Z"),
    submittedAt:
      options.status === TaskAssignmentStatus.SUBMITTED
        ? new Date("2026-12-02T10:00:00.000Z")
        : null,
    rejectedAt:
      options.status === TaskAssignmentStatus.REJECTED
        ? new Date("2026-12-03T10:00:00.000Z")
        : null,
    rejectionReason:
      options.status === TaskAssignmentStatus.REJECTED
        ? "Work needs further correction."
        : null,
    unassignedAt: options.unassignedAt ?? null,
  });
};

const createPendingSubmission = async (
  assignmentId: mongoose.Types.ObjectId,
) => {
  return TaskAssignmentSubmission.create({
    assignmentId,
    submittedBy: developer._id,
    completionNote: "Private completion note for test purposes.",
    evidenceLinks: ["https://example.com/private-evidence"],
    submittedAt: new Date("2026-12-02T10:00:00.000Z"),
    reviewStatus: SubmissionReviewStatus.PENDING,
  });
};

const makeActor = (user: InstanceType<typeof User>): ReportActor => ({
  id: user._id.toString(),
  role: user.role,
  departmentId: user.departmentId?.toString() ?? null,
  managerScope: user.managerScope,
});

const makeInput = (projectId: mongoose.Types.ObjectId, page = 1, limit = 20) =>
  projectTaskBottleneckReportSchema.parse({
    projectId: projectId.toString(),
    page,
    limit,
  });

let yesterday: Date;
let today: Date;
let tomorrow: Date;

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

  admin = await createUser(UserRole.ADMIN, "Admin");
  developer = await createUser(UserRole.DEVELOPER, "Developer");

  activeProject = await createProject("BOT-ACTIVE", admin._id);
  emptyProject = await createProject("BOT-EMPTY", admin._id);

  const now = new Date();
  today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  yesterday = new Date(today);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);

  tomorrow = new Date(today);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

  // Task-level bottlenecks.
  await createTask(activeProject._id, "Blocked and overdue task", {
    status: TaskStatus.BLOCKED,
    dueDate: yesterday,
  });

  await createTask(activeProject._id, "Overdue task", {
    status: TaskStatus.TODO,
    dueDate: yesterday,
  });

  await createTask(activeProject._id, "Awaiting approval task", {
    status: TaskStatus.AWAITING_APPROVAL,
    dueDate: tomorrow,
  });

  // Assignment-level bottlenecks.
  const blockedAssignmentTask = await createTask(
    activeProject._id,
    "Task with blocked assignment",
    { dueDate: tomorrow },
  );

  await createAssignment(blockedAssignmentTask._id, {
    status: TaskAssignmentStatus.BLOCKED,
  });

  const rejectedAssignmentTask = await createTask(
    activeProject._id,
    "Task with rejected assignment",
    { dueDate: tomorrow },
  );

  await createAssignment(rejectedAssignmentTask._id, {
    status: TaskAssignmentStatus.REJECTED,
  });

  const pendingReviewTask = await createTask(
    activeProject._id,
    "Task with pending submission review",
    { dueDate: tomorrow },
  );

  const submittedAssignment = await createAssignment(pendingReviewTask._id, {
    status: TaskAssignmentStatus.SUBMITTED,
  });

  await createPendingSubmission(submittedAssignment._id);

  // Subtasks must be included in project-wide bottleneck reports.
  const parentTask = await createTask(activeProject._id, "Normal parent task");

  await createTask(activeProject._id, "Awaiting approval subtask", {
    status: TaskStatus.AWAITING_APPROVAL,
    parentTaskId: parentTask._id,
  });

  // These tasks must not be counted as bottlenecks.
  await createTask(activeProject._id, "Normal task");

  await createTask(activeProject._id, "Completed overdue task", {
    status: TaskStatus.DONE,
    dueDate: yesterday,
  });

  await createTask(activeProject._id, "Task due today", {
    status: TaskStatus.IN_PROGRESS,
    dueDate: today,
  });

  // Historical blocked assignment must not contribute to the report.
  const historicalAssignmentTask = await createTask(
    activeProject._id,
    "Task with historical blocked assignment",
  );

  await createAssignment(historicalAssignmentTask._id, {
    status: TaskAssignmentStatus.BLOCKED,
    unassignedAt: new Date("2026-12-04T10:00:00.000Z"),
  });

  // A pending submission on an assignment no longer SUBMITTED is stale.
  const staleReviewTask = await createTask(
    activeProject._id,
    "Task with stale pending submission",
  );

  const inProgressAssignment = await createAssignment(staleReviewTask._id, {
    status: TaskAssignmentStatus.IN_PROGRESS,
  });

  await createPendingSubmission(inProgressAssignment._id);

  // A pending submission on an unassigned SUBMITTED record is historical.
  const unassignedSubmissionTask = await createTask(
    activeProject._id,
    "Task with unassigned pending submission",
  );

  const unassignedSubmittedAssignment = await createAssignment(
    unassignedSubmissionTask._id,
    {
      status: TaskAssignmentStatus.SUBMITTED,
      unassignedAt: new Date("2026-12-04T10:00:00.000Z"),
    },
  );

  await createPendingSubmission(unassignedSubmittedAssignment._id);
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

test("counts project bottlenecks once per affected task and includes subtasks", async () => {
  const report = await getProjectTaskBottleneckReport(
    makeInput(activeProject._id),
    makeActor(admin),
  );

  assert.equal(report.project._id, activeProject._id.toString());
  assert.equal(report.asOfDate, today.toISOString().slice(0, 10));

  assert.deepEqual(report.summary, {
    affectedTaskCount: 7,
    blockedTaskCount: 1,
    overdueTaskCount: 2,
    awaitingApprovalTaskCount: 2,
    blockedAssignmentCount: 1,
    rejectedAssignmentCount: 1,
    pendingSubmissionReviewCount: 1,
  });

  assert.equal(report.tasks.length, 7);
  assert.equal(report.pagination.totalItems, 7);

  const blockedAndOverdue = report.tasks.find(
    (task) => task.title === "Blocked and overdue task",
  );

  assert.ok(blockedAndOverdue);
  assert.deepEqual(blockedAndOverdue.bottleneckReasons, [
    "BLOCKED_TASK",
    "OVERDUE",
  ]);

  assert.ok(
    report.tasks.some((task) => task.title === "Awaiting approval subtask"),
    "Subtasks must be included.",
  );

  assert.ok(
    !report.tasks.some(
      (task) =>
        task.title === "Completed overdue task" ||
        task.title === "Task due today" ||
        task.title === "Normal task",
    ),
  );
});

test("returns relevant assignment details without private submission content", async () => {
  const report = await getProjectTaskBottleneckReport(
    makeInput(activeProject._id),
    makeActor(admin),
  );

  const blockedTask = report.tasks.find(
    (task) => task.title === "Task with blocked assignment",
  );

  assert.ok(blockedTask);
  assert.deepEqual(blockedTask.bottleneckReasons, ["BLOCKED_ASSIGNMENT"]);
  assert.equal(blockedTask.assignments.length, 1);
  assert.equal(blockedTask.assignments[0].status, TaskAssignmentStatus.BLOCKED);
  assert.equal(
    blockedTask.assignments[0].employee._id.toString(),
    developer._id.toString(),
  );

  const rejectedTask = report.tasks.find(
    (task) => task.title === "Task with rejected assignment",
  );

  assert.ok(rejectedTask);
  assert.equal(
    rejectedTask.assignments[0].status,
    TaskAssignmentStatus.REJECTED,
  );
  assert.equal(
    rejectedTask.assignments[0].rejectionReason,
    "Work needs further correction.",
  );

  const pendingTask = report.tasks.find(
    (task) => task.title === "Task with pending submission review",
  );

  assert.ok(pendingTask);
  assert.deepEqual(pendingTask.bottleneckReasons, [
    "PENDING_SUBMISSION_REVIEW",
  ]);
  assert.equal(pendingTask.assignments.length, 1);
  assert.equal(pendingTask.assignments[0].pendingSubmissions.length, 1);

  const pendingSubmission = pendingTask.assignments[0].pendingSubmissions[0];

  assert.equal(pendingSubmission.reviewStatus, SubmissionReviewStatus.PENDING);
  assert.equal("completionNote" in pendingSubmission, false);
  assert.equal("evidenceLinks" in pendingSubmission, false);
});

test("keeps summary totals independent of detail pagination", async () => {
  const firstPage = await getProjectTaskBottleneckReport(
    makeInput(activeProject._id, 1, 2),
    makeActor(admin),
  );

  assert.equal(firstPage.tasks.length, 2);
  assert.equal(firstPage.summary.affectedTaskCount, 7);
  assert.equal(firstPage.pagination.totalItems, 7);
  assert.equal(firstPage.pagination.totalPages, 4);
  assert.equal(firstPage.pagination.hasNextPage, true);
  assert.equal(firstPage.pagination.hasPreviousPage, false);

  const secondPage = await getProjectTaskBottleneckReport(
    makeInput(activeProject._id, 2, 2),
    makeActor(admin),
  );

  assert.equal(secondPage.tasks.length, 2);
  assert.equal(secondPage.summary.affectedTaskCount, 7);
  assert.equal(secondPage.pagination.hasNextPage, true);
  assert.equal(secondPage.pagination.hasPreviousPage, true);

  const allTasks = await getProjectTaskBottleneckReport(
    makeInput(activeProject._id),
    makeActor(admin),
  );

  assert.deepEqual(
    allTasks.tasks.map((task) => task._id.toString()),
    [...allTasks.tasks]
      .sort((a, b) => {
        const aDate = a.dueDate
          ? new Date(a.dueDate).getTime()
          : Number.MAX_SAFE_INTEGER;
        const bDate = b.dueDate
          ? new Date(b.dueDate).getTime()
          : Number.MAX_SAFE_INTEGER;

        return (
          aDate - bDate || a._id.toString().localeCompare(b._id.toString())
        );
      })
      .map((task) => task._id.toString()),
  );
});

test("returns zero summary and empty details for a project without tasks", async () => {
  const report = await getProjectTaskBottleneckReport(
    makeInput(emptyProject._id),
    makeActor(admin),
  );

  assert.deepEqual(report.summary, {
    affectedTaskCount: 0,
    blockedTaskCount: 0,
    overdueTaskCount: 0,
    awaitingApprovalTaskCount: 0,
    blockedAssignmentCount: 0,
    rejectedAssignmentCount: 0,
    pendingSubmissionReviewCount: 0,
  });

  assert.deepEqual(report.tasks, []);
  assert.equal(report.pagination.totalItems, 0);
  assert.equal(report.pagination.totalPages, 0);
  assert.equal(report.pagination.hasNextPage, false);
  assert.equal(report.pagination.hasPreviousPage, false);
});

test("returns a not-found domain error for a missing project", async () => {
  const missingProjectId = new mongoose.Types.ObjectId();

  await assert.rejects(
    getProjectTaskBottleneckReport(
      makeInput(missingProjectId),
      makeActor(admin),
    ),
    ReportNotFoundError,
  );
});
