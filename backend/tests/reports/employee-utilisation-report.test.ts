import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import Department, {
  DepartmentStatus,
} from "../../src/modules/departments/models/department.model.js";

import ResourceAllocation, {
  ResourceAllocationStatus,
} from "../../src/modules/resources/models/resource-allocation.model.js";

import User, {
  AccountStatus,
  EmploymentStatus,
  ManagerScope,
  UserRole,
} from "../../src/modules/users/models/user.model.js";

import { listEmployeeUtilisationReport } from "../../src/modules/reports/services/utilisation-report.service.js";

import {
  ReportAuthorizationError,
  type ReportActor,
} from "../../src/modules/reports/policies/report-access.policy.js";

import { employeeUtilisationReportSchema } from "../../src/modules/reports/validators/report.validator.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

const period = {
  startDate: "2026-12-01",
  endDate: "2026-12-31",
};

let departmentA: mongoose.Types.ObjectId;
let departmentB: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let developerAId: mongoose.Types.ObjectId;
let developerBId: mongoose.Types.ObjectId;

const createDepartment = async (name: string, code: string) => {
  const department = await Department.create({
    name,
    code,
    status: DepartmentStatus.ACTIVE,
  });

  return department._id;
};

const createUser = async (
  suffix: string,
  options: {
    role?: UserRole;
    departmentId?: mongoose.Types.ObjectId | null;
    weeklyCapacityHours?: number;
    accountStatus?: AccountStatus;
    employmentStatus?: EmploymentStatus;
  } = {},
) => {
  return User.create({
    firstName: options.role === UserRole.DEVELOPER ? "Developer" : "Report",
    lastName: suffix,
    email: `utilisation-${suffix}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `UTIL-${suffix}`,
    role: options.role ?? UserRole.DEVELOPER,
    designation: "Software Developer",
    departmentId: options.departmentId ?? null,
    weeklyCapacityHours: options.weeklyCapacityHours ?? 40,
    accountStatus: options.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus: options.employmentStatus ?? EmploymentStatus.ACTIVE,
  });
};

const createAllocation = async (
  userId: mongoose.Types.ObjectId,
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
    projectId: new mongoose.Types.ObjectId(),
    allocatedHours: options.hours,
    startDate: new Date(options.startDate),
    endDate: new Date(options.endDate),
    status: options.status ?? ResourceAllocationStatus.ACTIVE,
    createdBy,
  });
};

const makeInput = (overrides: Record<string, unknown> = {}) =>
  employeeUtilisationReportSchema.parse({
    ...period,
    ...overrides,
  });

const makeActor = (
  userId: mongoose.Types.ObjectId,
  role: UserRole,
  options: {
    departmentId?: mongoose.Types.ObjectId | null;
    managerScope?: ManagerScope;
  } = {},
): ReportActor => ({
  id: userId.toString(),
  role,
  departmentId: options.departmentId?.toString() ?? null,
  managerScope: options.managerScope,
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

  departmentA = await createDepartment("Utilisation Engineering", "UTIL-ENG");
  departmentB = await createDepartment("Utilisation Design", "UTIL-DES");

  const admin = await createUser("admin", {
    role: UserRole.ADMIN,
  });

  adminId = admin._id;

  const developerA = await createUser("developer-a", {
    departmentId: departmentA,
    weeklyCapacityHours: 40,
  });

  developerAId = developerA._id;

  const developerB = await createUser("developer-b", {
    departmentId: departmentB,
    weeklyCapacityHours: 40,
  });

  developerBId = developerB._id;

  await createUser("unassigned", {
    weeklyCapacityHours: 40,
  });

  await createUser("inactive-account", {
    departmentId: departmentA,
    accountStatus: AccountStatus.DISABLED,
  });

  await createUser("inactive-employment", {
    departmentId: departmentA,
    employmentStatus: EmploymentStatus.TERMINATED,
  });

  // Two allocations overlap for ten days: peak = 35 hours.
  await createAllocation(developerAId, adminId, {
    hours: 20,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-10T23:59:59.999Z",
  });

  await createAllocation(developerAId, adminId, {
    hours: 15,
    startDate: "2026-12-05T00:00:00.000Z",
    endDate: "2026-12-15T23:59:59.999Z",
  });

  // This allocation overlaps the second one, but not the first.
  await createAllocation(developerAId, adminId, {
    hours: 10,
    startDate: "2026-12-11T00:00:00.000Z",
    endDate: "2026-12-20T23:59:59.999Z",
  });

  // Must not contribute to active utilisation.
  await createAllocation(developerAId, adminId, {
    hours: 80,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-31T23:59:59.999Z",
    status: ResourceAllocationStatus.RELEASED,
  });

  // Must not contribute because it is outside the report period.
  await createAllocation(developerAId, adminId, {
    hours: 60,
    startDate: "2027-01-01T00:00:00.000Z",
    endDate: "2027-01-10T23:59:59.999Z",
  });

  // Deliberately over-allocated employee.
  await createAllocation(developerBId, adminId, {
    hours: 50,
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

test("calculates peak concurrent allocation and utilisation correctly", async () => {
  const result = await listEmployeeUtilisationReport(
    makeInput(),
    makeActor(adminId, UserRole.ADMIN),
  );

  const employee = result.employees.find(
    (entry) => entry._id === developerAId.toString(),
  );

  assert.ok(employee);

  assert.equal(employee.capacity.weeklyCapacityHours, 40);
  assert.equal(employee.capacity.maximumAllocatedHours, 35);
  assert.equal(employee.capacity.minimumAvailableHours, 5);
  assert.equal(employee.capacity.utilisationPercentage, 87.5);
  assert.equal(employee.capacity.isOverallocated, false);
});

test("reports over-allocation without clamping utilisation to 100 percent", async () => {
  const result = await listEmployeeUtilisationReport(
    makeInput(),
    makeActor(adminId, UserRole.ADMIN),
  );

  const employee = result.employees.find(
    (entry) => entry._id === developerBId.toString(),
  );

  assert.ok(employee);

  assert.equal(employee.capacity.maximumAllocatedHours, 50);
  assert.equal(employee.capacity.minimumAvailableHours, -10);
  assert.equal(employee.capacity.utilisationPercentage, 125);
  assert.equal(employee.capacity.isOverallocated, true);
});

test("excludes developers without a department and inactive employees", async () => {
  const result = await listEmployeeUtilisationReport(
    makeInput(),
    makeActor(adminId, UserRole.ADMIN),
  );

  const employeeIds = result.employees.map((entry) => entry.employeeId);

  assert.ok(employeeIds.includes("UTIL-developer-a"));
  assert.ok(employeeIds.includes("UTIL-developer-b"));
  assert.ok(!employeeIds.includes("UTIL-unassigned"));
  assert.ok(!employeeIds.includes("UTIL-inactive-account"));
  assert.ok(!employeeIds.includes("UTIL-inactive-employment"));
  assert.equal(result.pagination.total, 2);
});

test("departmental resource manager only receives own department employees", async () => {
  const manager = await createUser("department-manager", {
    role: UserRole.RESOURCE_MANAGER,
    departmentId: departmentA,
  });

  const result = await listEmployeeUtilisationReport(
    makeInput(),
    makeActor(manager._id, UserRole.RESOURCE_MANAGER, {
      departmentId: departmentA,
      managerScope: ManagerScope.DEPARTMENTAL,
    }),
  );

  assert.equal(result.pagination.total, 1);
  assert.equal(result.employees[0]._id, developerAId.toString());
});

test("departmental resource manager cannot request another department", async () => {
  const manager = await createUser("restricted-manager", {
    role: UserRole.RESOURCE_MANAGER,
    departmentId: departmentA,
  });

  await assert.rejects(
    listEmployeeUtilisationReport(
      makeInput({ departmentId: departmentB.toString() }),
      makeActor(manager._id, UserRole.RESOURCE_MANAGER, {
        departmentId: departmentA,
        managerScope: ManagerScope.DEPARTMENTAL,
      }),
    ),
    ReportAuthorizationError,
  );
});

test("developer cannot access department utilisation reports", async () => {
  const developer = await User.findById(developerAId);

  assert.ok(developer);

  await assert.rejects(
    listEmployeeUtilisationReport(
      makeInput(),
      makeActor(developer._id, UserRole.DEVELOPER, {
        departmentId: departmentA,
      }),
    ),
    ReportAuthorizationError,
  );
});

test("filters employees by department for an administrator", async () => {
  const result = await listEmployeeUtilisationReport(
    makeInput({ departmentId: departmentB.toString() }),
    makeActor(adminId, UserRole.ADMIN),
  );

  assert.equal(result.pagination.total, 1);
  assert.equal(result.employees[0]._id, developerBId.toString());
});

test("search matches employee identifiers", async () => {
  const result = await listEmployeeUtilisationReport(
    makeInput({ search: "UTIL-developer-a" }),
    makeActor(adminId, UserRole.ADMIN),
  );

  assert.equal(result.pagination.total, 1);
  assert.equal(result.employees[0]._id, developerAId.toString());
});

test("applies pagination to the employee result set", async () => {
  const result = await listEmployeeUtilisationReport(
    makeInput({ page: 2, limit: 1 }),
    makeActor(adminId, UserRole.ADMIN),
  );

  assert.equal(result.pagination.page, 2);
  assert.equal(result.pagination.limit, 1);
  assert.equal(result.pagination.total, 2);
  assert.equal(result.pagination.totalPages, 2);
  assert.equal(result.pagination.hasPreviousPage, true);
  assert.equal(result.pagination.hasNextPage, false);
  assert.equal(result.employees.length, 1);
});

test("returns the requested report period and calculation method", async () => {
  const result = await listEmployeeUtilisationReport(
    makeInput(),
    makeActor(adminId, UserRole.ADMIN),
  );

  assert.deepEqual(result.period, {
    startDate: period.startDate,
    endDate: period.endDate,
    calculation: "PEAK_CONCURRENT_WEEKLY_ALLOCATION",
  });
});
