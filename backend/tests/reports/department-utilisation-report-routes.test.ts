import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

import app from "../../src/app.js";

import Department, {
  DepartmentStatus,
} from "../../src/modules/departments/models/department.model.js";

import ResourceAllocation, {
  ResourceAllocationStatus,
} from "../../src/modules/resources/models/resource-allocation.model.js";

import User, {
  AccountStatus,
  AvailabilityStatus,
  EmploymentStatus,
  ManagerScope,
  UserRole,
} from "../../src/modules/users/models/user.model.js";

import { generateAccessToken } from "../../src/modules/auth/services/token.service.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

const startDate = "2026-12-01";
const endDate = "2026-12-31";

let departmentA: mongoose.Types.ObjectId;
let departmentB: mongoose.Types.ObjectId;

let adminToken: string;
let centralManagerToken: string;
let departmentalManagerToken: string;
let miniAdminToken: string;
let developerToken: string;

const createDepartment = async (
  name: string,
  code: string,
  status = DepartmentStatus.ACTIVE,
) => {
  const department = await Department.create({
    name,
    code,
    description: `${name} department utilisation route test.`,
    status,
    headOfDepartmentId: null,
  });

  return department._id;
};

const createUser = async ({
  role = UserRole.DEVELOPER,
  departmentId = null,
  managerScope,
}: {
  role?: UserRole;
  departmentId?: mongoose.Types.ObjectId | null;
  managerScope?: ManagerScope;
} = {}) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: "Department",
    lastName: `Route ${uniqueId.slice(-6)}`,
    email: `department-route-${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `DEPT-REPORT-${uniqueId}`,
    designation: "Department Report Route Test",
    role,
    departmentId,
    managerScope,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    availabilityStatus: AvailabilityStatus.FREE,
    weeklyCapacityHours: 40,
  });
};

const authenticatedGet = (path: string, token: string) =>
  request(app).get(path).set("Authorization", `Bearer ${token}`);

const reportPath = () =>
  `/api/v1/reports/utilisation/departments?startDate=${startDate}&endDate=${endDate}`;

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

  departmentA = await createDepartment("Department Route Engineering", "DRE");

  departmentB = await createDepartment("Department Route Product", "DRP");

  await createDepartment("Department Route Empty", "DRZ");

  await createDepartment(
    "Department Route Inactive",
    "DRI",
    DepartmentStatus.INACTIVE,
  );

  const admin = await createUser({
    role: UserRole.ADMIN,
  });

  const centralManager = await createUser({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.CENTRAL,
  });

  const departmentalManager = await createUser({
    role: UserRole.RESOURCE_MANAGER,
    departmentId: departmentA,
    managerScope: ManagerScope.DEPARTMENTAL,
  });

  const miniAdmin = await createUser({
    role: UserRole.MINI_ADMIN,
    departmentId: departmentA,
  });

  const developerA = await createUser({
    role: UserRole.DEVELOPER,
    departmentId: departmentA,
  });

  const developerB = await createUser({
    role: UserRole.DEVELOPER,
    departmentId: departmentB,
  });

  adminToken = generateAccessToken(admin._id.toString());
  centralManagerToken = generateAccessToken(centralManager._id.toString());
  departmentalManagerToken = generateAccessToken(
    departmentalManager._id.toString(),
  );
  miniAdminToken = generateAccessToken(miniAdmin._id.toString());
  developerToken = generateAccessToken(developerA._id.toString());

  await ResourceAllocation.create([
    {
      userId: developerA._id,
      projectId: new mongoose.Types.ObjectId(),
      allocatedHours: 20,
      startDate: new Date("2026-12-01T00:00:00.000Z"),
      endDate: new Date("2026-12-31T23:59:59.999Z"),
      status: ResourceAllocationStatus.ACTIVE,
      createdBy: admin._id,
    },
    {
      userId: developerB._id,
      projectId: new mongoose.Types.ObjectId(),
      allocatedHours: 10,
      startDate: new Date("2026-12-01T00:00:00.000Z"),
      endDate: new Date("2026-12-31T23:59:59.999Z"),
      status: ResourceAllocationStatus.ACTIVE,
      createdBy: admin._id,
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

test("rejects unauthenticated department utilisation report requests", async () => {
  const response = await request(app).get(reportPath());

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test("allows ADMIN to retrieve all active department utilisation summaries", async () => {
  const response = await authenticatedGet(reportPath(), adminToken);

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const report = response.body.data;

  assert.equal(report.period.startDate, startDate);
  assert.equal(report.period.endDate, endDate);
  assert.equal(
    report.period.calculation,
    "SUM_OF_EMPLOYEE_PEAK_CONCURRENT_ALLOCATIONS",
  );

  assert.equal(report.departments.length, 3);

  const departmentAReport = report.departments.find(
    (entry: { _id: string }) => entry._id === departmentA.toString(),
  );

  assert.ok(departmentAReport);
  assert.equal(departmentAReport.employeeCount, 1);
  assert.equal(departmentAReport.capacity.totalWeeklyCapacityHours, 40);
  assert.equal(departmentAReport.capacity.totalAllocatedHours, 20);
  assert.equal(departmentAReport.capacity.totalAvailableHours, 20);
  assert.equal(departmentAReport.capacity.utilisationPercentage, 50);
  assert.equal(departmentAReport.capacity.overallocatedEmployeeCount, 0);

  const emptyDepartment = report.departments.find(
    (entry: { code: string }) => entry.code === "DRZ",
  );

  assert.ok(emptyDepartment);
  assert.equal(emptyDepartment.employeeCount, 0);
  assert.equal(emptyDepartment.capacity.totalWeeklyCapacityHours, 0);
  assert.equal(emptyDepartment.capacity.totalAllocatedHours, 0);
  assert.equal(emptyDepartment.capacity.totalAvailableHours, 0);
  assert.equal(emptyDepartment.capacity.utilisationPercentage, 0);
  assert.equal(emptyDepartment.capacity.overallocatedEmployeeCount, 0);

  assert.equal(
    report.departments.some((entry: { code: string }) => entry.code === "DRI"),
    false,
  );
});

test("allows ADMIN to filter the report to one department", async () => {
  const response = await authenticatedGet(
    `${reportPath()}&departmentId=${departmentB.toString()}`,
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.departments.length, 1);
  assert.equal(response.body.data.departments[0]._id, departmentB.toString());
});

test("allows CENTRAL RESOURCE_MANAGER to retrieve all active departments", async () => {
  const response = await authenticatedGet(reportPath(), centralManagerToken);

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.departments.length, 3);
});

test("restricts departmental RESOURCE_MANAGER to their own department", async () => {
  const response = await authenticatedGet(
    reportPath(),
    departmentalManagerToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.departments.length, 1);
  assert.equal(response.body.data.departments[0]._id, departmentA.toString());
});

test("denies departmental RESOURCE_MANAGER access to another department", async () => {
  const response = await authenticatedGet(
    `${reportPath()}&departmentId=${departmentB.toString()}`,
    departmentalManagerToken,
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("restricts MINI_ADMIN to their own department", async () => {
  const response = await authenticatedGet(reportPath(), miniAdminToken);

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.departments.length, 1);
  assert.equal(response.body.data.departments[0]._id, departmentA.toString());
});

test("denies DEVELOPER access to department-wide utilisation reports", async () => {
  const response = await authenticatedGet(reportPath(), developerToken);

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("rejects invalid and reversed report date ranges", async () => {
  const invalidDateResponse = await authenticatedGet(
    `/api/v1/reports/utilisation/departments?startDate=invalid&endDate=${endDate}`,
    adminToken,
  );

  assert.equal(invalidDateResponse.status, 400);
  assert.equal(invalidDateResponse.body.success, false);

  const reversedDateResponse = await authenticatedGet(
    "/api/v1/reports/utilisation/departments?startDate=2026-12-31&endDate=2026-12-01",
    adminToken,
  );

  assert.equal(reversedDateResponse.status, 400);
  assert.equal(reversedDateResponse.body.success, false);
});
