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

import ResourceAllocation, {
  ResourceAllocationStatus,
} from "../../src/modules/resources/models/resource-allocation.model.js";

import { getProjectResourceReport } from "../../src/modules/reports/services/project-resource-report.service.js";

import {
  ReportNotFoundError,
  type ReportActor,
} from "../../src/modules/reports/policies/report-access.policy.js";

import { projectResourceReportSchema } from "../../src/modules/reports/validators/report.validator.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

const period = {
  startDate: "2026-12-01",
  endDate: "2026-12-31",
};

let admin: InstanceType<typeof User>;
let developerA: InstanceType<typeof User>;
let developerB: InstanceType<typeof User>;
let inactiveDeveloper: InstanceType<typeof User>;

let activeProject: InstanceType<typeof Project>;
let emptyProject: InstanceType<typeof Project>;
let completedProject: InstanceType<typeof Project>;
let cancelledProject: InstanceType<typeof Project>;

const createUser = async (
  suffix: string,
  options: {
    role?: UserRole;
    accountStatus?: AccountStatus;
    employmentStatus?: EmploymentStatus;
  } = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: "Report",
    lastName: suffix,
    email: `project-resource-${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `PR-${uniqueId}`,
    designation: "Software Developer",
    role: options.role ?? UserRole.DEVELOPER,
    accountStatus: options.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus: options.employmentStatus ?? EmploymentStatus.ACTIVE,
    departmentId: new mongoose.Types.ObjectId(),
    weeklyCapacityHours: 40,
  });
};

const createProject = async (
  code: string,
  ownerId: mongoose.Types.ObjectId,
  status: ProjectStatus = ProjectStatus.ACTIVE,
) => {
  return Project.create({
    name: `Project Resource ${code}`,
    code,
    description: "Project resource report integration test.",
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

const createAllocation = async (
  userId: mongoose.Types.ObjectId,
  projectId: mongoose.Types.ObjectId,
  createdBy: mongoose.Types.ObjectId,
  options: {
    hours: number;
    startDate: string;
    endDate: string;
    status?: ResourceAllocationStatus;
  },
) => {
  return ResourceAllocation.create({
    userId,
    projectId,
    allocatedHours: options.hours,
    startDate: new Date(options.startDate),
    endDate: new Date(options.endDate),
    status: options.status ?? ResourceAllocationStatus.ACTIVE,
    createdBy,
  });
};

const makeActor = (user: InstanceType<typeof User>): ReportActor => ({
  id: user._id.toString(),
  role: user.role,
  departmentId: user.departmentId?.toString() ?? null,
  managerScope: user.managerScope,
});

const makeInput = (projectId: mongoose.Types.ObjectId) =>
  projectResourceReportSchema.parse({
    ...period,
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

  admin = await createUser("admin", {
    role: UserRole.ADMIN,
  });

  developerA = await createUser("developer-a");
  developerB = await createUser("developer-b");

  inactiveDeveloper = await createUser("inactive-developer", {
    accountStatus: AccountStatus.DISABLED,
    employmentStatus: EmploymentStatus.TERMINATED,
  });

  activeProject = await createProject("PR-ACTIVE", admin._id);

  emptyProject = await createProject("PR-EMPTY", admin._id);

  completedProject = await createProject(
    "PR-COMPLETED",
    admin._id,
    ProjectStatus.COMPLETED,
  );

  cancelledProject = await createProject(
    "PR-CANCELLED",
    admin._id,
    ProjectStatus.CANCELLED,
  );

  // Developer A: two overlapping allocations peak at 35 hours.
  await createAllocation(developerA._id, activeProject._id, admin._id, {
    hours: 20,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-10T23:59:59.999Z",
  });

  await createAllocation(developerA._id, activeProject._id, admin._id, {
    hours: 15,
    startDate: "2026-12-05T00:00:00.000Z",
    endDate: "2026-12-15T23:59:59.999Z",
  });

  // Sequential allocation: must not be added to the previous peak.
  await createAllocation(developerA._id, activeProject._id, admin._id, {
    hours: 10,
    startDate: "2026-12-16T00:00:00.000Z",
    endDate: "2026-12-31T23:59:59.999Z",
  });

  // Developer B contributes an independent peak of 25 hours.
  await createAllocation(developerB._id, activeProject._id, admin._id, {
    hours: 25,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-31T23:59:59.999Z",
  });

  // Inactive employee's ACTIVE allocation remains reportable.
  await createAllocation(inactiveDeveloper._id, activeProject._id, admin._id, {
    hours: 12,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-31T23:59:59.999Z",
  });

  // Released and completed allocations must not be included.
  await createAllocation(developerA._id, activeProject._id, admin._id, {
    hours: 50,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-31T23:59:59.999Z",
    status: ResourceAllocationStatus.RELEASED,
  });

  await createAllocation(developerA._id, activeProject._id, admin._id, {
    hours: 60,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-31T23:59:59.999Z",
    status: ResourceAllocationStatus.COMPLETED,
  });

  // Active allocation outside the requested period.
  await createAllocation(developerA._id, activeProject._id, admin._id, {
    hours: 70,
    startDate: "2027-01-01T00:00:00.000Z",
    endDate: "2027-01-31T23:59:59.999Z",
  });

  await createAllocation(developerA._id, completedProject._id, admin._id, {
    hours: 8,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-31T23:59:59.999Z",
  });

  await createAllocation(developerA._id, cancelledProject._id, admin._id, {
    hours: 6,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-31T23:59:59.999Z",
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

test("aggregates project resources and individual peak concurrent allocations", async () => {
  const report = await getProjectResourceReport(
    makeInput(activeProject._id),
    makeActor(admin),
  );

  assert.equal(report.period.startDate, period.startDate);
  assert.equal(report.period.endDate, period.endDate);
  assert.equal(
    report.period.calculation,
    "SUM_OF_EMPLOYEE_PEAK_CONCURRENT_PROJECT_ALLOCATIONS",
  );

  assert.equal(report.project._id, activeProject._id.toString());
  assert.equal(report.project.status, ProjectStatus.ACTIVE);

  assert.equal(report.summary.resourceCount, 3);
  assert.equal(report.summary.activeAllocationCount, 5);

  // 35 + 25 + 12 = 72 weekly hours.
  assert.equal(report.summary.totalPeakConcurrentWeeklyHours, 72);

  const resourceA = report.resources.find(
    (resource) => resource.employee._id === developerA._id.toString(),
  );

  assert.ok(resourceA);
  assert.equal(resourceA.peakConcurrentWeeklyAllocatedHours, 35);
  assert.equal(resourceA.allocations.length, 3);

  const resourceB = report.resources.find(
    (resource) => resource.employee._id === developerB._id.toString(),
  );

  assert.ok(resourceB);
  assert.equal(resourceB.peakConcurrentWeeklyAllocatedHours, 25);
  assert.equal(resourceB.allocations.length, 1);
});

test("includes active allocations belonging to inactive employees", async () => {
  const report = await getProjectResourceReport(
    makeInput(activeProject._id),
    makeActor(admin),
  );

  const resource = report.resources.find(
    (entry) => entry.employee._id === inactiveDeveloper._id.toString(),
  );

  assert.ok(resource);
  assert.equal(resource.employee.accountStatus, AccountStatus.DISABLED);
  assert.equal(resource.employee.employmentStatus, EmploymentStatus.TERMINATED);
  assert.equal(resource.peakConcurrentWeeklyAllocatedHours, 12);
});

test("returns zero summary values and an empty resource list when no allocations match", async () => {
  const report = await getProjectResourceReport(
    makeInput(emptyProject._id),
    makeActor(admin),
  );

  assert.equal(report.summary.resourceCount, 0);
  assert.equal(report.summary.activeAllocationCount, 0);
  assert.equal(report.summary.totalPeakConcurrentWeeklyHours, 0);
  assert.deepEqual(report.resources, []);
});

test("includes the current COMPLETED project status without rejecting the report", async () => {
  const report = await getProjectResourceReport(
    makeInput(completedProject._id),
    makeActor(admin),
  );

  assert.equal(report.project.status, ProjectStatus.COMPLETED);
  assert.equal(report.summary.resourceCount, 1);
  assert.equal(report.summary.activeAllocationCount, 1);
  assert.equal(report.summary.totalPeakConcurrentWeeklyHours, 8);
});

test("includes the current CANCELLED project status without rejecting the report", async () => {
  const report = await getProjectResourceReport(
    makeInput(cancelledProject._id),
    makeActor(admin),
  );

  assert.equal(report.project.status, ProjectStatus.CANCELLED);
  assert.equal(report.summary.resourceCount, 1);
  assert.equal(report.summary.activeAllocationCount, 1);
  assert.equal(report.summary.totalPeakConcurrentWeeklyHours, 6);
});

test("throws ReportNotFoundError when the project does not exist", async () => {
  const missingProjectId = new mongoose.Types.ObjectId();

  await assert.rejects(
    getProjectResourceReport(makeInput(missingProjectId), makeActor(admin)),
    ReportNotFoundError,
  );
});
