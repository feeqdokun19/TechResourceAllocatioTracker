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

import Department, {
  DepartmentStatus,
} from "../../src/modules/departments/models/department.model.js";

import {
  generateAccessToken,
} from "../../src/modules/auth/services/token.service.js";

const TEST_DATABASE = "tech_resource_tracker_test";
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let superAdminToken: string;
let adminToken: string;
let developerToken: string;

let departmentId: mongoose.Types.ObjectId;
let activeAccountId: mongoose.Types.ObjectId;

const validId = () => new mongoose.Types.ObjectId().toString();

const createUser = async ({
  role = UserRole.DEVELOPER,
  accountStatus = AccountStatus.ACTIVE,
  employmentStatus = EmploymentStatus.ACTIVE,
  firstName = "Account",
  lastName = "Directory Fixture",
  department = departmentId,
}: {
  role?: UserRole;
  accountStatus?: AccountStatus;
  employmentStatus?: EmploymentStatus;
  firstName?: string;
  lastName?: string;
  department?: mongoose.Types.ObjectId | null;
} = {}) => {
  const uniqueId = validId();

  return User.create({
    firstName,
    lastName: `${lastName} ${uniqueId.slice(-6)}`,
    email: `account-${uniqueId}@example.test`,
    passwordHash: "test-password-hash",
    employeeId: `TRAT-${uniqueId}`,
    role,
    designation: "Account Directory Test User",
    departmentId: department,
    accountStatus,
    employmentStatus,
    availabilityStatus: AvailabilityStatus.FREE,
    weeklyCapacityHours: 40,
  });
};

const authenticatedGet = (path: string, token: string) =>
  request(app).get(path).set("Authorization", `Bearer ${token}`);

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

  const department = await Department.create({
    name: "Account Directory Engineering",
    code: "ACC-ENG",
    description: "Account directory integration test department.",
    status: DepartmentStatus.ACTIVE,
    headOfDepartmentId: null,
  });

  departmentId = department._id;

  const superAdmin = await createUser({
    role: UserRole.SUPER_ADMIN,
    firstName: "Super",
  });

  const admin = await createUser({
    role: UserRole.ADMIN,
    firstName: "Admin",
  });

  const developer = await createUser({
    role: UserRole.DEVELOPER,
    firstName: "Developer",
  });

  superAdminToken = generateAccessToken(superAdmin._id.toString());
  adminToken = generateAccessToken(admin._id.toString());
  developerToken = generateAccessToken(developer._id.toString());

  const activeAccount = await createUser({
    firstName: "Searchable",
    lastName: "Active Account",
  });

  activeAccountId = activeAccount._id;

  await createUser({
    firstName: "Pending",
    accountStatus: AccountStatus.PENDING,
  });

  await createUser({
    firstName: "Suspended",
    accountStatus: AccountStatus.SUSPENDED,
  });

  await createUser({
    firstName: "Disabled",
    accountStatus: AccountStatus.DISABLED,
  });

  await createUser({
    firstName: "Inactive",
    employmentStatus: EmploymentStatus.INACTIVE,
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

test("rejects unauthenticated account directory requests", async () => {
  const response = await request(app).get("/api/v1/users/accounts");

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});

test("allows SUPER_ADMIN to retrieve managed accounts", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/accounts",
    superAdminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.ok(Array.isArray(response.body.data.accounts));
  assert.ok(response.body.data.accounts.length >= 7);
});

test("allows ADMIN to retrieve managed accounts", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/accounts",
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
});

test("rejects users without administrative roles", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/accounts",
    developerToken,
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test("includes all four account statuses by default", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/accounts",
    adminToken,
  );

  assert.equal(response.status, 200);

  const returnedStatuses = new Set(
    response.body.data.accounts.map(
      (account: { accountStatus: AccountStatus }) => account.accountStatus,
    ),
  );

  for (const status of Object.values(AccountStatus)) {
    assert.equal(
      returnedStatuses.has(status),
      true,
      `Expected account status ${status} in the directory.`,
    );
  }
});

test("supports filtering by account status", async () => {
  const response = await authenticatedGet(
    `/api/v1/users/accounts?accountStatus=${AccountStatus.PENDING}`,
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.ok(response.body.data.accounts.length >= 1);

  for (const account of response.body.data.accounts) {
    assert.equal(account.accountStatus, AccountStatus.PENDING);
  }
});

test("supports filtering by role and employment status", async () => {
  const response = await authenticatedGet(
    `/api/v1/users/accounts?role=${UserRole.DEVELOPER}&employmentStatus=${EmploymentStatus.INACTIVE}`,
    adminToken,
  );

  assert.equal(response.status, 200);
  assert.ok(response.body.data.accounts.length >= 1);

  for (const account of response.body.data.accounts) {
    assert.equal(account.role, UserRole.DEVELOPER);
    assert.equal(account.employmentStatus, EmploymentStatus.INACTIVE);
  }
});

test("supports searching by name and employee ID", async () => {
  const target = await User.findById(activeAccountId).select(
    "firstName employeeId",
  );

  assert.ok(target);

  const nameResponse = await authenticatedGet(
    `/api/v1/users/accounts?search=${encodeURIComponent(target.firstName)}`,
    adminToken,
  );

  assert.equal(nameResponse.status, 200);
  assert.ok(
    nameResponse.body.data.accounts.some(
      (account: { id: string }) => account.id === activeAccountId.toString(),
    ),
  );

  const employeeResponse = await authenticatedGet(
    `/api/v1/users/accounts?search=${encodeURIComponent(target.employeeId)}`,
    adminToken,
  );

  assert.equal(employeeResponse.status, 200);
  assert.ok(
    employeeResponse.body.data.accounts.some(
      (account: { id: string }) => account.id === activeAccountId.toString(),
    ),
  );
});

test("supports pagination and returns correct pagination metadata", async () => {
  const firstPage = await authenticatedGet(
    "/api/v1/users/accounts?limit=2&page=1",
    adminToken,
  );

  assert.equal(firstPage.status, 200);
  assert.equal(firstPage.body.data.accounts.length, 2);
  assert.equal(firstPage.body.data.pagination.page, 1);
  assert.equal(firstPage.body.data.pagination.limit, 2);
  assert.ok(firstPage.body.data.pagination.total >= 7);
  assert.equal(firstPage.body.data.pagination.hasPreviousPage, false);
  assert.equal(firstPage.body.data.pagination.hasNextPage, true);

  const secondPage = await authenticatedGet(
    "/api/v1/users/accounts?limit=2&page=2",
    adminToken,
  );

  assert.equal(secondPage.status, 200);
  assert.equal(secondPage.body.data.accounts.length, 2);
  assert.equal(secondPage.body.data.pagination.hasPreviousPage, true);
});

test("returns department details and only approved safe account fields", async () => {
  const response = await authenticatedGet(
    "/api/v1/users/accounts?search=Searchable",
    adminToken,
  );

  assert.equal(response.status, 200);

  const account = response.body.data.accounts.find(
    (item: { id: string }) => item.id === activeAccountId.toString(),
  );

  assert.ok(account);
  assert.equal(account.firstName, "Searchable");
  assert.equal(account.role, UserRole.DEVELOPER);
  assert.equal(account.accountStatus, AccountStatus.ACTIVE);
  assert.equal(account.department.id, departmentId.toString());
  assert.equal(account.department.name, "Account Directory Engineering");
  assert.equal(account.department.code, "ACC-ENG");
  assert.equal(account.mustChangePassword, false);

  for (const privateField of [
    "passwordHash",
    "tokenVersion",
    "passwordChangedAt",
    "allocationRevision",
    "managerId",
    "managerScope",
    "professionalProfile",
  ]) {
    assert.equal(
      Object.hasOwn(account, privateField),
      false,
      `Account directory must not expose ${privateField}.`,
    );
  }
});

test("rejects invalid and unknown query parameters", async () => {
  const invalidLimit = await authenticatedGet(
    "/api/v1/users/accounts?limit=101",
    adminToken,
  );

  assert.equal(invalidLimit.status, 400);

  const invalidStatus = await authenticatedGet(
    "/api/v1/users/accounts?accountStatus=UNKNOWN",
    adminToken,
  );

  assert.equal(invalidStatus.status, 400);

  const unknownParameter = await authenticatedGet(
    "/api/v1/users/accounts?unexpected=value",
    adminToken,
  );

  assert.equal(unknownParameter.status, 400);
});
