import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

import app from "../../src/app.js";

import User, {
  AccountStatus,
  AvailabilityStatus,
  EmploymentStatus,
  ManagerScope,
  UserRole,
} from "../../src/modules/users/models/user.model.js";

import Department, {
  DepartmentStatus,
} from "../../src/modules/departments/models/department.model.js";

import { generateAccessToken } from "../../src/modules/auth/services/token.service.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let departmentA: mongoose.Types.ObjectId;
let departmentB: mongoose.Types.ObjectId;

let superAdminToken: string;
let adminToken: string;
let centralManagerToken: string;
let departmentalManagerToken: string;
let miniAdminToken: string;
let developerToken: string;
let stakeholderToken: string;

let directoryEmployeeId: mongoose.Types.ObjectId;

const validId = () => new mongoose.Types.ObjectId().toString();

const createDepartment = async (name: string, code: string) => {
  const department = await Department.create({
    name,
    code,
    description: `${name} directory integration test department.`,
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: null,
  });

  return department._id;
};

const createUser = async ({
  role = UserRole.DEVELOPER,
  departmentId = null,
  managerScope,
  accountStatus = AccountStatus.ACTIVE,
  employmentStatus = EmploymentStatus.ACTIVE,
  availabilityStatus = AvailabilityStatus.FREE,
  designation = "Directory Fixture Developer",
}: {
  role?: UserRole;
  departmentId?: mongoose.Types.ObjectId | null;
  managerScope?: ManagerScope;
  accountStatus?: AccountStatus;
  employmentStatus?: EmploymentStatus;
  availabilityStatus?: AvailabilityStatus;
  designation?: string;
} = {}) => {
  const uniqueId = validId();

  const user = await User.create({
    firstName: "Directory",
    lastName: `Fixture ${uniqueId.slice(-6)}`,
    email: `${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `TRAT-${uniqueId}`,
    role,
    designation,
    departmentId,
    managerScope,
    accountStatus,
    employmentStatus,
    availabilityStatus,
    weeklyCapacityHours: 40,
  });

  return user;
};

const authenticatedGet = (path: string, token: string) => {
  return request(app).get(path).set("Authorization", `Bearer ${token}`);
};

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

  departmentA = await createDepartment("Directory Engineering", "DIR-ENG");

  departmentB = await createDepartment("Directory Product", "DIR-PROD");

  const superAdmin = await createUser({
    role: UserRole.SUPER_ADMIN,
  });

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

  const developer = await createUser({
    role: UserRole.DEVELOPER,
    departmentId: departmentA,
  });

  const stakeholder = await createUser({
    role: UserRole.STAKEHOLDER,
    departmentId: departmentA,
  });

  superAdminToken = generateAccessToken(superAdmin._id.toString());
  adminToken = generateAccessToken(admin._id.toString());
  centralManagerToken = generateAccessToken(centralManager._id.toString());
  departmentalManagerToken = generateAccessToken(
    departmentalManager._id.toString(),
  );
  miniAdminToken = generateAccessToken(miniAdmin._id.toString());
  developerToken = generateAccessToken(developer._id.toString());
  stakeholderToken = generateAccessToken(stakeholder._id.toString());

  const directoryEmployee = await createUser({
    role: UserRole.DEVELOPER,
    departmentId: departmentA,
    designation: "Directory Fixture Backend Developer",
  });

  directoryEmployeeId = directoryEmployee._id;

  await createUser({
    role: UserRole.DEVELOPER,
    departmentId: departmentB,
    designation: "Directory Fixture Frontend Developer",
  });

  await createUser({
    role: UserRole.DEVELOPER,
    departmentId: departmentA,
    employmentStatus: EmploymentStatus.INACTIVE,
    designation: "Directory Fixture Inactive Developer",
  });

  await createUser({
    role: UserRole.DEVELOPER,
    departmentId: departmentA,
    accountStatus: AccountStatus.PENDING,
    designation: "Directory Fixture Pending Developer",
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

test("rejects unauthenticated staff directory requests", async () => {
  const response = await request(app).get("/api/v1/users/directory");

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test("allows SUPER_ADMIN to retrieve staff across departments", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/directory",
    superAdminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.ok(response.body.data.employees.length >= 2);

  const departmentIds = response.body.data.employees
    .map(
      (employee: { department: { _id: string } | null }) =>
        employee.department?._id,
    )
    .filter(Boolean);

  assert.ok(departmentIds.includes(departmentA.toString()));
  assert.ok(departmentIds.includes(departmentB.toString()));
});

test("allows ADMIN to retrieve staff across departments", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/directory",
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const departmentIds = response.body.data.employees
    .map(
      (employee: { department: { _id: string } | null }) =>
        employee.department?._id,
    )
    .filter(Boolean);

  assert.ok(departmentIds.includes(departmentA.toString()));
  assert.ok(departmentIds.includes(departmentB.toString()));
});

test("allows CENTRAL RESOURCE_MANAGER to retrieve staff across departments", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/directory",
    centralManagerToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const departmentIds = response.body.data.employees
    .map(
      (employee: { department: { _id: string } | null }) =>
        employee.department?._id,
    )
    .filter(Boolean);

  assert.ok(departmentIds.includes(departmentA.toString()));
  assert.ok(departmentIds.includes(departmentB.toString()));
});

test("restricts DEPARTMENTAL RESOURCE_MANAGER to their own department", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/directory",
    departmentalManagerToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  for (const employee of response.body.data.employees) {
    assert.equal(employee.department?._id, departmentA.toString());
  }
});

test("prevents DEPARTMENTAL RESOURCE_MANAGER from overriding their department scope", async () => {
  const response = await authenticatedGet(
    `/api/v1/users/directory?departmentId=${departmentB}`,
    departmentalManagerToken,
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("restricts MINI_ADMIN to their own department", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/directory",
    miniAdminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  for (const employee of response.body.data.employees) {
    assert.equal(employee.department?._id, departmentA.toString());
  }
});

test("rejects DEVELOPER and STAKEHOLDER directory access", async () => {
  const responses = await Promise.all([
    authenticatedGet("/api/v1/users/directory", developerToken),
    authenticatedGet("/api/v1/users/directory", stakeholderToken),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 403);
    assert.equal(response.body.success, false);
  }
});

test("returns only active accounts and active employment by default", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/directory",
    adminToken,
  );

  assert.equal(response.status, 200);

  const employeeIds = response.body.data.employees.map(
    (employee: { _id: string }) => employee._id,
  );

  const inactiveEmployee = await User.findOne({
    designation: "Directory Fixture Inactive Developer",
  });

  const pendingEmployee = await User.findOne({
    designation: "Directory Fixture Pending Developer",
  });

  assert.ok(inactiveEmployee);
  assert.ok(pendingEmployee);

  assert.equal(employeeIds.includes(inactiveEmployee._id.toString()), false);
  assert.equal(employeeIds.includes(pendingEmployee._id.toString()), false);
});

test("allows filtering by inactive employment while excluding pending accounts", async () => {
  const response = await authenticatedGet(
    `/api/v1/users/directory?employmentStatus=${EmploymentStatus.INACTIVE}`,
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.ok(response.body.data.employees.length >= 1);

  for (const employee of response.body.data.employees) {
    assert.equal(employee.employmentStatus, EmploymentStatus.INACTIVE);
  }
});

test("supports search and pagination", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/directory?search=Directory%20Fixture&limit=1&page=1",
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.employees.length, 1);
  assert.equal(response.body.data.pagination.page, 1);
  assert.equal(response.body.data.pagination.limit, 1);
  assert.ok(response.body.data.pagination.total >= 2);
  assert.ok(response.body.data.pagination.totalPages >= 2);
  assert.equal(response.body.data.pagination.hasPreviousPage, false);
  assert.equal(response.body.data.pagination.hasNextPage, true);

  const secondPage = await authenticatedGet(
    "/api/v1/users/directory?search=Directory%20Fixture&limit=1&page=2",
    adminToken,
  );

  assert.equal(secondPage.status, 200);
  assert.equal(secondPage.body.data.employees.length, 1);
  assert.equal(secondPage.body.data.pagination.hasPreviousPage, true);
});

test("returns the approved safe employee projection", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/directory?search=Backend%20Developer",
    adminToken,
  );

  assert.equal(response.status, 200);

  const employee = response.body.data.employees.find(
    (item: { _id: string }) => item._id === directoryEmployeeId.toString(),
  );

  assert.ok(employee);

  assert.equal(employee.firstName, "Directory");
  assert.equal(employee.role, UserRole.DEVELOPER);
  assert.equal(employee.designation, "Directory Fixture Backend Developer");
  assert.equal(employee.department._id, departmentA.toString());
  assert.equal(employee.department.name, "Directory Engineering");
  assert.equal(employee.department.code, "DIR-ENG");
  assert.equal(employee.employmentStatus, EmploymentStatus.ACTIVE);
  assert.equal(employee.availabilityStatus, AvailabilityStatus.FREE);
  assert.equal(employee.weeklyCapacityHours, 40);

  for (const privateField of [
    "email",
    "passwordHash",
    "managerId",
    "managerScope",
    "professionalProfile",
    "activatedBy",
    "activatedAt",
    "lastLoginAt",
    "passwordChangedAt",
    "allocationRevision",
  ]) {
    assert.equal(
      Object.hasOwn(employee, privateField),
      false,
      `Directory response must not expose ${privateField}.`,
    );
  }

  assert.deepEqual(
    Object.keys(employee.department).sort(),
    ["_id", "code", "name"].sort(),
  );
});

test("rejects invalid query parameters", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/directory?limit=101",
    adminToken,
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test("includes all six organizational roles in the authorized staff directory", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/directory",
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const returnedRoles = [
    ...new Set(
      response.body.data.employees.map(
        (employee: { role: UserRole }) => employee.role,
      ),
    ),
  ].sort();

  const expectedRoles = [
    UserRole.DEVELOPER,
    UserRole.RESOURCE_MANAGER,
    UserRole.MINI_ADMIN,
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.STAKEHOLDER,
  ].sort();

  assert.deepEqual(returnedRoles, expectedRoles);
});

test("filters the staff directory by a selected organizational role", async () => {
  const response = await authenticatedGet(
    `/api/v1/users/directory?role=${UserRole.STAKEHOLDER}`,
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.ok(response.body.data.employees.length >= 1);

  for (const employee of response.body.data.employees) {
    assert.equal(employee.role, UserRole.STAKEHOLDER);
  }
});
