import test from "node:test";
import assert from "node:assert/strict";

import {
  UserRole,
  ManagerScope,
} from "../../src/modules/users/models/user.model.js";

import {
  authorizeStaffDirectory,
  StaffDirectoryAuthorizationError,
} from "../../src/modules/users/policies/staff-directory.policy.js";

const departmentA = "507f1f77bcf86cd799439011";
const departmentB = "507f1f77bcf86cd799439012";

const actor = (
  role: UserRole,
  options: {
    departmentId?: string | null;
    managerScope?: ManagerScope;
  } = {},
) => ({
  id: "507f1f77bcf86cd799439099",
  role,
  ...options,
});

test("SUPER_ADMIN can access all departments or request a specific department", () => {
  assert.deepEqual(authorizeStaffDirectory(actor(UserRole.SUPER_ADMIN)), {});

  assert.deepEqual(
    authorizeStaffDirectory(actor(UserRole.SUPER_ADMIN), departmentA),
    { departmentId: departmentA },
  );
});

test("ADMIN can access all departments or request a specific department", () => {
  assert.deepEqual(authorizeStaffDirectory(actor(UserRole.ADMIN)), {});

  assert.deepEqual(
    authorizeStaffDirectory(actor(UserRole.ADMIN), departmentA),
    { departmentId: departmentA },
  );
});

test("CENTRAL RESOURCE_MANAGER can access all departments", () => {
  assert.deepEqual(
    authorizeStaffDirectory(
      actor(UserRole.RESOURCE_MANAGER, {
        managerScope: ManagerScope.CENTRAL,
      }),
    ),
    {},
  );
});

test("CENTRAL RESOURCE_MANAGER can filter by a specific department", () => {
  assert.deepEqual(
    authorizeStaffDirectory(
      actor(UserRole.RESOURCE_MANAGER, {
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
      authorizeStaffDirectory(
        actor(UserRole.RESOURCE_MANAGER, {
          departmentId: departmentA,
          managerScope: ManagerScope.CENTRAL,
        }),
      ),
    StaffDirectoryAuthorizationError,
  );
});

test("RESOURCE_MANAGER with an invalid or missing scope is rejected", () => {
  assert.throws(
    () => authorizeStaffDirectory(actor(UserRole.RESOURCE_MANAGER)),
    StaffDirectoryAuthorizationError,
  );
});

test("DEPARTMENTAL RESOURCE_MANAGER is restricted to their department", () => {
  assert.deepEqual(
    authorizeStaffDirectory(
      actor(UserRole.RESOURCE_MANAGER, {
        departmentId: departmentA,
        managerScope: ManagerScope.DEPARTMENTAL,
      }),
    ),
    { departmentId: departmentA },
  );
});

test("DEPARTMENTAL RESOURCE_MANAGER can explicitly request their own department", () => {
  assert.deepEqual(
    authorizeStaffDirectory(
      actor(UserRole.RESOURCE_MANAGER, {
        departmentId: departmentA,
        managerScope: ManagerScope.DEPARTMENTAL,
      }),
      departmentA,
    ),
    { departmentId: departmentA },
  );
});

test("DEPARTMENTAL RESOURCE_MANAGER cannot request another department", () => {
  assert.throws(
    () =>
      authorizeStaffDirectory(
        actor(UserRole.RESOURCE_MANAGER, {
          departmentId: departmentA,
          managerScope: ManagerScope.DEPARTMENTAL,
        }),
        departmentB,
      ),
    StaffDirectoryAuthorizationError,
  );
});

test("DEPARTMENTAL RESOURCE_MANAGER without a department is rejected", () => {
  assert.throws(
    () =>
      authorizeStaffDirectory(
        actor(UserRole.RESOURCE_MANAGER, {
          managerScope: ManagerScope.DEPARTMENTAL,
        }),
      ),
    StaffDirectoryAuthorizationError,
  );
});

test("department-scoped access compares ObjectId strings case-insensitively", () => {
  assert.deepEqual(
    authorizeStaffDirectory(
      actor(UserRole.MINI_ADMIN, {
        departmentId: departmentA,
      }),
      departmentA.toUpperCase(),
    ),
    { departmentId: departmentA },
  );
});

test("MINI_ADMIN is restricted to their own department", () => {
  assert.deepEqual(
    authorizeStaffDirectory(
      actor(UserRole.MINI_ADMIN, {
        departmentId: departmentA,
      }),
    ),
    { departmentId: departmentA },
  );
});

test("MINI_ADMIN cannot request another department", () => {
  assert.throws(
    () =>
      authorizeStaffDirectory(
        actor(UserRole.MINI_ADMIN, {
          departmentId: departmentA,
        }),
        departmentB,
      ),
    StaffDirectoryAuthorizationError,
  );
});

test("MINI_ADMIN without a department is rejected", () => {
  assert.throws(
    () => authorizeStaffDirectory(actor(UserRole.MINI_ADMIN)),
    StaffDirectoryAuthorizationError,
  );
});

test("DEVELOPER and STAKEHOLDER cannot access the staff directory", () => {
  for (const role of [UserRole.DEVELOPER, UserRole.STAKEHOLDER]) {
    assert.throws(
      () => authorizeStaffDirectory(actor(role)),
      StaffDirectoryAuthorizationError,
    );
  }
});

test("ADMIN cannot request a malformed department ID directly through the policy", () => {
  assert.throws(
    () => authorizeStaffDirectory(actor(UserRole.ADMIN), "not-a-valid-id"),
    StaffDirectoryAuthorizationError,
  );
});

test("DEPARTMENTAL RESOURCE_MANAGER with a malformed department ID is rejected", () => {
  assert.throws(
    () =>
      authorizeStaffDirectory(
        actor(UserRole.RESOURCE_MANAGER, {
          departmentId: "not-a-valid-id",
          managerScope: ManagerScope.DEPARTMENTAL,
        }),
      ),
    StaffDirectoryAuthorizationError,
  );
});

test("MINI_ADMIN with a malformed department ID is rejected", () => {
  assert.throws(
    () =>
      authorizeStaffDirectory(
        actor(UserRole.MINI_ADMIN, {
          departmentId: "not-a-valid-id",
        }),
      ),
    StaffDirectoryAuthorizationError,
  );
});

test("department-scoped access normalises valid uppercase ObjectId strings", () => {
  assert.deepEqual(
    authorizeStaffDirectory(
      actor(UserRole.RESOURCE_MANAGER, {
        departmentId: departmentA.toUpperCase(),
        managerScope: ManagerScope.DEPARTMENTAL,
      }),
    ),
    { departmentId: departmentA },
  );
});
