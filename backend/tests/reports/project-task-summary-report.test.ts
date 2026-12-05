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

import { getProjectTaskSummaryReport } from "../../src/modules/reports/services/project-task-summary-report.service.js";

import {
  ReportNotFoundError,
  type ReportActor,
} from "../../src/modules/reports/policies/report-access.policy.js";

import { projectTaskSummaryReportSchema } from "../../src/modules/reports/validators/report.validator.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let admin: InstanceType<typeof User>;
let activeProject: InstanceType<typeof Project>;
let emptyProject: InstanceType<typeof Project>;

const createUser = async () => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: "Summary",
    lastName: "Admin",
    email: `task-summary-${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `TS-${uniqueId}`,
    designation: "Report Administrator",
    role: UserRole.ADMIN,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });
};

const createProject = async (
  code: string,
  ownerId: mongoose.Types.ObjectId,
  status = ProjectStatus.ACTIVE,
) => {
  return Project.create({
    name: `Task Summary ${code}`,
    code,
    description: "Project task summary integration test.",
    departmentId: new mongoose.Types.ObjectId(),
    ownerId,
    createdBy: ownerId,
    startDate: new Date("2026-01-01T00:00:00.000Z"),
    targetEndDate: new Date("2027-12-31T23:59:59.999Z"),
    status,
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

const makeActor = (user: InstanceType<typeof User>): ReportActor => ({
  id: user._id.toString(),
  role: user.role,
  departmentId: user.departmentId?.toString() ?? null,
  managerScope: user.managerScope,
});

const makeInput = (projectId: mongoose.Types.ObjectId) =>
  projectTaskSummaryReportSchema.parse({
    projectId: projectId.toString(),
  });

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

  admin = await createUser();

  activeProject = await createProject("TS-ACTIVE", admin._id);
  emptyProject = await createProject("TS-EMPTY", admin._id);

  const today = new Date();
  const todayUtc = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );

  const yesterday = new Date(todayUtc);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);

  const tomorrow = new Date(todayUtc);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

  const todoParent = await createTask(
    activeProject._id,
    "Task summary TODO parent",
    {
      status: TaskStatus.TODO,
      priority: TaskPriority.HIGH,
      dueDate: yesterday,
    },
  );

  await createTask(activeProject._id, "Task summary IN PROGRESS", {
    status: TaskStatus.IN_PROGRESS,
    priority: TaskPriority.CRITICAL,
  });

  await createTask(activeProject._id, "Task summary BLOCKED", {
    status: TaskStatus.BLOCKED,
    priority: TaskPriority.HIGH,
  });

  await createTask(activeProject._id, "Task summary AWAITING APPROVAL", {
    status: TaskStatus.AWAITING_APPROVAL,
    priority: TaskPriority.LOW,
  });

  await createTask(activeProject._id, "Task summary DONE", {
    status: TaskStatus.DONE,
    priority: TaskPriority.MEDIUM,
    dueDate: yesterday,
  });

  await createTask(activeProject._id, "Task summary due today", {
    status: TaskStatus.IN_PROGRESS,
    dueDate: todayUtc,
  });

  await createTask(activeProject._id, "Task summary due tomorrow", {
    status: TaskStatus.TODO,
    dueDate: tomorrow,
  });

  await createTask(activeProject._id, "Task summary subtask", {
    status: TaskStatus.DONE,
    priority: TaskPriority.CRITICAL,
    parentTaskId: todoParent._id,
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

test("aggregates every project task status and priority, including subtasks", async () => {
  const report = await getProjectTaskSummaryReport(
    makeInput(activeProject._id),
    makeActor(admin),
  );

  assert.equal(report.project._id, activeProject._id.toString());

  assert.equal(report.summary.totalTasks, 8);

  assert.deepEqual(report.summary.tasksByStatus, {
    [TaskStatus.TODO]: 2,
    [TaskStatus.IN_PROGRESS]: 2,
    [TaskStatus.BLOCKED]: 1,
    [TaskStatus.AWAITING_APPROVAL]: 1,
    [TaskStatus.DONE]: 2,
  });

  assert.deepEqual(report.summary.tasksByPriority, {
    [TaskPriority.LOW]: 1,
    [TaskPriority.MEDIUM]: 3,
    [TaskPriority.HIGH]: 2,
    [TaskPriority.CRITICAL]: 2,
  });

  assert.equal(report.summary.overdueTaskCount, 1);
  assert.equal(report.summary.completionPercentage, 25);
});

test("returns zero counts and zero completion for an empty project", async () => {
  const report = await getProjectTaskSummaryReport(
    makeInput(emptyProject._id),
    makeActor(admin),
  );

  assert.equal(report.summary.totalTasks, 0);
  assert.equal(report.summary.overdueTaskCount, 0);
  assert.equal(report.summary.completionPercentage, 0);

  for (const count of Object.values(report.summary.tasksByStatus)) {
    assert.equal(count, 0);
  }

  for (const count of Object.values(report.summary.tasksByPriority)) {
    assert.equal(count, 0);
  }
});

test("returns 404 domain error for a missing project", async () => {
  const missingProjectId = new mongoose.Types.ObjectId();

  await assert.rejects(
    getProjectTaskSummaryReport(makeInput(missingProjectId), makeActor(admin)),
    ReportNotFoundError,
  );
});
