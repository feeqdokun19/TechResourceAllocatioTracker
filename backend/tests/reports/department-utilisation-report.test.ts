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

import { listDepartmentUtilisationReport } from "../../src/modules/reports/services/department-utilisation-report.service.js";

import {
  ReportAuthorizationError,
  type ReportActor,
} from "../../src/modules/reports/policies/report-access.policy.js";

import { departmentUtilisationReportSchema } from "../../src/modules/reports/validators/report.validator.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

const period = {
  startDate: "2026-12-01",
  endDate: "2026-12-31",
};

let departmentA: mongoose.Types.ObjectId;
let departmentB: mongoose.Types.ObjectId;
let emptyDepartment: mongoose.Types.ObjectId;
let inactiveDepartment: mongoose.Types.ObjectId;

let adminId: mongoose.Types.ObjectId;
let developerAId: mongoose.Types.ObjectId;
let developerBId: mongoose.Types.ObjectId;

const createDepartment = async (
  name: string,
  code: string,
  status = DepartmentStatus.ACTIVE,
) => {
  const department = await Department.create({
    name,
    code,
    description: `${name} department utilisation test.`,
    status,
    headOfDepartmentId: null,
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
    managerScope?: ManagerScope;
  } = {},
) => {
  return User.create({
    firstName: "Department",
    lastName: `Report ${suffix}`,
    email: `department-utilisation-${suffix}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `DEPT-UTIL-${suffix}`,
    designation: "Software Developer",
    role: options.role ?? UserRole.DEVELOPER,
    departmentId: options.departmentId ?? null,
    weeklyCapacityHours: options.weeklyCapacityHours ?? 40,
    accountStatus: options.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus: options.employmentStatus ?? EmploymentStatus.ACTIVE,
    managerScope: options.managerScope,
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
  departmentUtilisationReportSchema.parse({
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

  departmentA = await createDepartment(
    "Department Utilisation Engineering",
    "DUTIL-ENG",
  );

  departmentB = await createDepartment(
    "Department Utilisation Product",
    "DUTIL-PROD",
  );

  emptyDepartment = await createDepartment(
    "Department Utilisation Empty",
    "DUTIL-EMPTY",
  );

  inactiveDepartment = await createDepartment(
    "Department Utilisation Inactive",
    "DUTIL-INACTIVE",
    DepartmentStatus.INACTIVE,
  );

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

  await createUser("inactive-department-developer", {
    departmentId: inactiveDepartment,
  });

  await createUser("inactive-account", {
    departmentId: departmentA,
    accountStatus: AccountStatus.DISABLED,
  });

  await createUser("inactive-employment", {
    departmentId: departmentA,
    employmentStatus: EmploymentStatus.TERMINATED,
  });

  // Peak concurrent allocation for developer A is 35 hours.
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

  await createAllocation(developerAId, adminId, {
    hours: 10,
    startDate: "2026-12-11T00:00:00.000Z",
    endDate: "2026-12-20T23:59:59.999Z",
  });

  // Released allocation must not contribute.
  await createAllocation(developerAId, adminId, {
    hours: 80,
    startDate: "2026-12-01T00:00:00.000Z",
    endDate: "2026-12-31T23:59:59.999Z",
    status: ResourceAllocationStatus.RELEASED,
  });

  // Allocation outside the report period must not contribute.
  await createAllocation(developerAId, adminId, {
    hours: 60,
    startDate: "2027-01-01T00:00:00.000Z",
    endDate: "2027-01-10T23:59:59.999Z",
  });

  // Developer B is overallocated by 10 hours.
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

test("aggregates department capacity and peak concurrent allocations", async () => {
  const result = await listDepartmentUtilisationReport(
    makeInput(),
    makeActor(adminId, UserRole.ADMIN),
  );

  const engineering = result.departments.find(
    (department) => department._id === departmentA.toString(),
  );

  assert.ok(engineering);

  assert.equal(engineering.employeeCount, 1);
  assert.equal(engineering.capacity.totalWeeklyCapacityHours, 40);
  assert.equal(engineering.capacity.totalAllocatedHours, 35);
  assert.equal(engineering.capacity.totalAvailableHours, 5);
  assert.equal(engineering.capacity.utilisationPercentage, 87.5);
  assert.equal(engineering.capacity.overallocatedEmployeeCount, 0);
});

test("counts overallocated employees and preserves utilisation above 100 percent", async () => {
  const result = await listDepartmentUtilisationReport(
    makeInput(),
    makeActor(adminId, UserRole.ADMIN),
  );

  const product = result.departments.find(
    (department) => department._id === departmentB.toString(),
  );

  assert.ok(product);

  assert.equal(product.employeeCount, 1);
  assert.equal(product.capacity.totalWeeklyCapacityHours, 40);
  assert.equal(product.capacity.totalAllocatedHours, 50);
  assert.equal(product.capacity.totalAvailableHours, -10);
  assert.equal(product.capacity.utilisationPercentage, 125);
  assert.equal(product.capacity.overallocatedEmployeeCount, 1);
});

test("includes active departments with zero developers and zero capacity", async () => {
  const result = await listDepartmentUtilisationReport(
    makeInput(),
    makeActor(adminId, UserRole.ADMIN),
  );

  const empty = result.departments.find(
    (department) => department._id === emptyDepartment.toString(),
  );

  assert.ok(empty);

  assert.equal(empty.employeeCount, 0);
  assert.deepEqual(empty.capacity, {
    totalWeeklyCapacityHours: 0,
    totalAllocatedHours: 0,
    totalAvailableHours: 0,
    utilisationPercentage: 0,
    overallocatedEmployeeCount: 0,
  });
});

test("excludes inactive departments", async () => {
  const result = await listDepartmentUtilisationReport(
    makeInput(),
    makeActor(adminId, UserRole.ADMIN),
  );

  const departmentIds = result.departments.map((department) => department._id);

  assert.ok(!departmentIds.includes(inactiveDepartment.toString()));
});

test("excludes inactive accounts and inactive employment from department totals", async () => {
  const result = await listDepartmentUtilisationReport(
    makeInput(),
    makeActor(adminId, UserRole.ADMIN),
  );

  const engineering = result.departments.find(
    (department) => department._id === departmentA.toString(),
  );

  assert.ok(engineering);
  assert.equal(engineering.employeeCount, 1);
  assert.equal(engineering.capacity.totalWeeklyCapacityHours, 40);
});

test("returns the requested period and aggregation method", async () => {
  const result = await listDepartmentUtilisationReport(
    makeInput(),
    makeActor(adminId, UserRole.ADMIN),
  );

  assert.deepEqual(result.period, {
    startDate: period.startDate,
    endDate: period.endDate,
    calculation: "SUM_OF_EMPLOYEE_PEAK_CONCURRENT_ALLOCATIONS",
  });
});

test("allows CENTRAL RESOURCE_MANAGER to retrieve all active departments", async () => {
  const manager = await createUser("central-manager", {
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.CENTRAL,
  });

  const result = await listDepartmentUtilisationReport(
    makeInput(),
    makeActor(manager._id, UserRole.RESOURCE_MANAGER, {
      managerScope: ManagerScope.CENTRAL,
    }),
  );

  assert.equal(result.departments.length, 3);
});

test("restricts departmental RESOURCE_MANAGER to their own department", async () => {
  const manager = await createUser("department-manager", {
    role: UserRole.RESOURCE_MANAGER,
    departmentId: departmentA,
    managerScope: ManagerScope.DEPARTMENTAL,
  });

  const result = await listDepartmentUtilisationReport(
    makeInput(),
    makeActor(manager._id, UserRole.RESOURCE_MANAGER, {
      departmentId: departmentA,
      managerScope: ManagerScope.DEPARTMENTAL,
    }),
  );

  assert.equal(result.departments.length, 1);
  assert.equal(result.departments[0]._id, departmentA.toString());
});

test("restricts MINI_ADMIN to their own department", async () => {
  const miniAdmin = await createUser("mini-admin", {
    role: UserRole.MINI_ADMIN,
    departmentId: departmentB,
  });

  const result = await listDepartmentUtilisationReport(
    makeInput(),
    makeActor(miniAdmin._id, UserRole.MINI_ADMIN, {
      departmentId: departmentB,
    }),
  );

  assert.equal(result.departments.length, 1);
  assert.equal(result.departments[0]._id, departmentB.toString());
});

test("denies departmental RESOURCE_MANAGER access to another department", async () => {
  const manager = await createUser("restricted-manager", {
    role: UserRole.RESOURCE_MANAGER,
    departmentId: departmentA,
    managerScope: ManagerScope.DEPARTMENTAL,
  });

  await assert.rejects(
    listDepartmentUtilisationReport(
      makeInput({ departmentId: departmentB.toString() }),
      makeActor(manager._id, UserRole.RESOURCE_MANAGER, {
        departmentId: departmentA,
        managerScope: ManagerScope.DEPARTMENTAL,
      }),
    ),
    ReportAuthorizationError,
  );
});

test("allows ADMIN to filter the report to one department", async () => {
  const result = await listDepartmentUtilisationReport(
    makeInput({ departmentId: departmentB.toString() }),
    makeActor(adminId, UserRole.ADMIN),
  );

  assert.equal(result.departments.length, 1);
  assert.equal(result.departments[0]._id, departmentB.toString());
});

test("denies DEVELOPER access to department utilisation reports", async () => {
  const developer = await User.findById(developerAId);

  assert.ok(developer);

  await assert.rejects(
    listDepartmentUtilisationReport(
      makeInput(),
      makeActor(developer._id, UserRole.DEVELOPER, {
        departmentId: departmentA,
      }),
    ),
    ReportAuthorizationError,
  );
});
