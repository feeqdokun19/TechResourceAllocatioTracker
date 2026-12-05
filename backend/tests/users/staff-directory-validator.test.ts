import test from "node:test";
import assert from "node:assert/strict";

import {
  AvailabilityStatus,
  EmploymentStatus,
  UserRole,
} from "../../src/modules/users/models/user.model.js";

import { listStaffDirectorySchema } from "../../src/modules/users/validators/staff-directory.validator.js";

const departmentId = "507f1f77bcf86cd799439011";

test("applies default pagination and ACTIVE employment status", () => {
  const result = listStaffDirectorySchema.safeParse({});

  assert.equal(result.success, true);

  if (!result.success) return;

  assert.deepEqual(result.data, {
    page: 1,
    limit: 20,
    employmentStatus: EmploymentStatus.ACTIVE,
  });
});

test("accepts valid pagination and coerces query strings to numbers", () => {
  const result = listStaffDirectorySchema.safeParse({
    page: "2",
    limit: "50",
  });

  assert.equal(result.success, true);

  if (!result.success) return;

  assert.equal(result.data.page, 2);
  assert.equal(result.data.limit, 50);
});

test("accepts a trimmed search term", () => {
  const result = listStaffDirectorySchema.safeParse({
    search: "  Backend Developer  ",
  });

  assert.equal(result.success, true);

  if (!result.success) return;

  assert.equal(result.data.search, "Backend Developer");
});

test("rejects an empty search term", () => {
  assert.equal(
    listStaffDirectorySchema.safeParse({ search: "   " }).success,
    false,
  );
});

test("rejects search terms longer than 100 characters", () => {
  assert.equal(
    listStaffDirectorySchema.safeParse({
      search: "a".repeat(101),
    }).success,
    false,
  );
});

test("accepts a valid department ID", () => {
  assert.equal(
    listStaffDirectorySchema.safeParse({
      departmentId,
    }).success,
    true,
  );
});

test("rejects an invalid department ID", () => {
  assert.equal(
    listStaffDirectorySchema.safeParse({
      departmentId: "invalid-id",
    }).success,
    false,
  );
});

test("accepts valid role, availability, and employment filters", () => {
  const result = listStaffDirectorySchema.safeParse({
    role: UserRole.DEVELOPER,
    availabilityStatus: AvailabilityStatus.FREE,
    employmentStatus: EmploymentStatus.INACTIVE,
  });

  assert.equal(result.success, true);
});

test("rejects invalid role, availability, and employment filters", () => {
  for (const input of [
    { role: "UNKNOWN_ROLE" },
    { availabilityStatus: "UNKNOWN_STATUS" },
    { employmentStatus: "UNKNOWN_STATUS" },
  ]) {
    assert.equal(listStaffDirectorySchema.safeParse(input).success, false);
  }
});

test("rejects page values below one and non-integer values", () => {
  for (const page of ["0", "-1", "1.5"]) {
    assert.equal(listStaffDirectorySchema.safeParse({ page }).success, false);
  }
});

test("rejects limits below one and above 100", () => {
  for (const limit of ["0", "101"]) {
    assert.equal(listStaffDirectorySchema.safeParse({ limit }).success, false);
  }
});

test("rejects unknown query parameters", () => {
  assert.equal(
    listStaffDirectorySchema.safeParse({
      unexpected: "value",
    }).success,
    false,
  );
});
