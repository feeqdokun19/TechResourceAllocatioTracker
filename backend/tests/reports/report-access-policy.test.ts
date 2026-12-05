import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
  authorizeDepartmentReport,
  ReportAuthorizationError,
} from "../../src/modules/reports/policies/report-access.policy.js";

import {
  UserRole,
  ManagerScope,
} from "../../src/modules/users/models/user.model.js";

const departmentA = new mongoose.Types.ObjectId().toString();
const departmentB = new mongoose.Types.ObjectId().toString();

const createActor = (
  role: UserRole,
  options: {
    departmentId?: string | null;
    managerScope?: ManagerScope;
  } = {},
) => ({
  id: new mongoose.Types.ObjectId().toString(),
  role,
  ...options,
});

test("SUPER_ADMIN can access all departments or request one department", () => {
  assert.deepEqual(
    authorizeDepartmentReport(createActor(UserRole.SUPER_ADMIN)),
    {},
  );

  assert.deepEqual(
    authorizeDepartmentReport(createActor(UserRole.SUPER_ADMIN), departmentA),
    { departmentId: departmentA },
  );
});

test("ADMIN can access all departments or request one department", () => {
  assert.deepEqual(authorizeDepartmentReport(createActor(UserRole.ADMIN)), {});

  assert.deepEqual(
    authorizeDepartmentReport(createActor(UserRole.ADMIN), departmentA),
    { departmentId: departmentA },
  );
});

test("CENTRAL RESOURCE_MANAGER can access all departments", () => {
  assert.deepEqual(
    authorizeDepartmentReport(
      createActor(UserRole.RESOURCE_MANAGER, {
        managerScope: ManagerScope.CENTRAL,
      }),
    ),
    {},
  );
});

test("CENTRAL RESOURCE_MANAGER can request a specific department", () => {
  assert.deepEqual(
    authorizeDepartmentReport(
      createActor(UserRole.RESOURCE_MANAGER, {
        managerScope: ManagerScope.CENTRAL,
      }),
      departmentA,
    ),
    { departmentId: departmentA },
  );
});

test("CENTRAL RESOURCE_MANAGER with a department assignment is rejected", () => {
  assert.throws(
    () =>
      authorizeDepartmentReport(
        createActor(UserRole.RESOURCE_MANAGER, {
          departmentId: departmentA,
          managerScope: ManagerScope.CENTRAL,
        }),
      ),
    ReportAuthorizationError,
  );
});

test("RESOURCE_MANAGER without a valid scope is rejected", () => {
  assert.throws(
    () => authorizeDepartmentReport(createActor(UserRole.RESOURCE_MANAGER)),
    ReportAuthorizationError,
  );
});

test("DEPARTMENTAL RESOURCE_MANAGER is restricted to own department", () => {
  assert.deepEqual(
    authorizeDepartmentReport(
      createActor(UserRole.RESOURCE_MANAGER, {
        departmentId: departmentA,
        managerScope: ManagerScope.DEPARTMENTAL,
      }),
    ),
    { departmentId: departmentA },
  );
});

test("DEPARTMENTAL RESOURCE_MANAGER cannot request another department", () => {
  assert.throws(
    () =>
      authorizeDepartmentReport(
        createActor(UserRole.RESOURCE_MANAGER, {
          departmentId: departmentA,
          managerScope: ManagerScope.DEPARTMENTAL,
        }),
        departmentB,
      ),
    ReportAuthorizationError,
  );
});

test("DEPARTMENTAL RESOURCE_MANAGER without a department is rejected", () => {
  assert.throws(
    () =>
      authorizeDepartmentReport(
        createActor(UserRole.RESOURCE_MANAGER, {
          managerScope: ManagerScope.DEPARTMENTAL,
        }),
      ),
    ReportAuthorizationError,
  );
});

test("MINI_ADMIN can access reports for own department", () => {
  assert.deepEqual(
    authorizeDepartmentReport(
      createActor(UserRole.MINI_ADMIN, {
        departmentId: departmentA,
      }),
    ),
    { departmentId: departmentA },
  );
});

test("MINI_ADMIN cannot request another department", () => {
  assert.throws(
    () =>
      authorizeDepartmentReport(
        createActor(UserRole.MINI_ADMIN, {
          departmentId: departmentA,
        }),
        departmentB,
      ),
    ReportAuthorizationError,
  );
});

test("MINI_ADMIN without a department is rejected", () => {
  assert.throws(
    () => authorizeDepartmentReport(createActor(UserRole.MINI_ADMIN)),
    ReportAuthorizationError,
  );
});

test("DEVELOPER and STAKEHOLDER cannot access department reports", () => {
  for (const role of [UserRole.DEVELOPER, UserRole.STAKEHOLDER]) {
    assert.throws(
      () => authorizeDepartmentReport(createActor(role)),
      ReportAuthorizationError,
    );
  }
});

test("invalid requested department IDs are rejected", () => {
  assert.throws(
    () =>
      authorizeDepartmentReport(
        createActor(UserRole.ADMIN),
        "invalid-department-id",
      ),
    /valid department ID/,
  );
});

test("department-scoped access compares ObjectId strings case-insensitively", () => {
  assert.deepEqual(
    authorizeDepartmentReport(
      createActor(UserRole.MINI_ADMIN, {
        departmentId: departmentA,
      }),
      departmentA.toUpperCase(),
    ),
    { departmentId: departmentA },
  );
});
