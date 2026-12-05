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
let developerAId: mongoose.Types.ObjectId;

let adminToken: string;
let departmentalManagerToken: string;
let miniAdminToken: string;
let developerToken: string;

const createDepartment = async (name: string, code: string) => {
  const department = await Department.create({
    name,
    code,
    description: `${name} report route test department.`,
    status: DepartmentStatus.ACTIVE,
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
    firstName: "Report",
    lastName: `Route ${uniqueId.slice(-6)}`,
    email: `report-route-${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `REPORT-${uniqueId}`,
    designation: "Report Route Test Employee",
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
  `/api/v1/reports/utilisation/employees?startDate=${startDate}&endDate=${endDate}`;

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

  departmentA = await createDepartment("Report Route Engineering", "RPT-ENG");

  departmentB = await createDepartment("Report Route Product", "RPT-PROD");

  const admin = await createUser({
    role: UserRole.ADMIN,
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

  const developer = await createUser({
    role: UserRole.DEVELOPER,
    departmentId: departmentA,
  });

  const developerB = await createUser({
    role: UserRole.DEVELOPER,
    departmentId: departmentB,
  });

  developerAId = developer._id;

  adminToken = generateAccessToken(admin._id.toString());
  departmentalManagerToken = generateAccessToken(
    departmentalManager._id.toString(),
  );
  miniAdminToken = generateAccessToken(miniAdmin._id.toString());
  developerToken = generateAccessToken(developer._id.toString());

  await ResourceAllocation.create({
    userId: developerAId,
    projectId: new mongoose.Types.ObjectId(),
    allocatedHours: 20,
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: new Date("2026-12-31T23:59:59.999Z"),
    status: ResourceAllocationStatus.ACTIVE,
    createdBy: admin._id,
  });

  await ResourceAllocation.create({
    userId: developerB._id,
    projectId: new mongoose.Types.ObjectId(),
    allocatedHours: 10,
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

test("rejects unauthenticated employee utilisation report requests", async () => {
  const response = await request(app).get(reportPath());

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test("allows ADMIN to retrieve employee utilisation across departments", async () => {
  const response = await authenticatedGet(reportPath(), adminToken);

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const report = response.body.data;

  assert.equal(report.period.startDate, startDate);
  assert.equal(report.period.endDate, endDate);
  assert.equal(report.period.calculation, "PEAK_CONCURRENT_WEEKLY_ALLOCATION");

  assert.equal(report.pagination.page, 1);
  assert.equal(report.pagination.limit, 20);
  assert.equal(report.pagination.total, 2);
  assert.equal(report.employees.length, 2);

  const employee = report.employees.find(
    (entry: { capacity: { maximumAllocatedHours: number } }) =>
      entry.capacity.maximumAllocatedHours === 20,
  );

  assert.ok(employee);
  assert.equal(employee.capacity.weeklyCapacityHours, 40);
  assert.equal(employee.capacity.minimumAvailableHours, 20);
  assert.equal(employee.capacity.utilisationPercentage, 50);
  assert.equal(employee.capacity.isOverallocated, false);
  assert.equal(employee.department._id, departmentA.toString());
});

test("rejects invalid and reversed report date ranges", async () => {
  const invalidDateResponse = await authenticatedGet(
    `/api/v1/reports/utilisation/employees?startDate=invalid&endDate=${endDate}`,
    adminToken,
  );

  assert.equal(invalidDateResponse.status, 400);
  assert.equal(invalidDateResponse.body.success, false);

  const reversedDateResponse = await authenticatedGet(
    "/api/v1/reports/utilisation/employees?startDate=2026-12-31&endDate=2026-12-01",
    adminToken,
  );

  assert.equal(reversedDateResponse.status, 400);
  assert.equal(reversedDateResponse.body.success, false);
});

test("restricts departmental RESOURCE_MANAGER to their own department", async () => {
  const response = await authenticatedGet(
    reportPath(),
    departmentalManagerToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.pagination.total, 1);
  assert.equal(response.body.data.employees.length, 1);
  assert.equal(
    response.body.data.employees[0].department._id,
    departmentA.toString(),
  );
});

test("denies departmental RESOURCE_MANAGER access to another department", async () => {
  const response = await authenticatedGet(
    `${reportPath()}&departmentId=${departmentB.toString()}`,
    departmentalManagerToken,
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("allows MINI_ADMIN to retrieve utilisation for their own department", async () => {
  const response = await authenticatedGet(reportPath(), miniAdminToken);

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.pagination.total, 1);
  assert.equal(
    response.body.data.employees[0].department._id,
    departmentA.toString(),
  );
});

test("denies DEVELOPER access to department-wide utilisation reports", async () => {
  const response = await authenticatedGet(reportPath(), developerToken);

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});
