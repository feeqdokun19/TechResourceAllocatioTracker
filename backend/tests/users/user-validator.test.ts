import test from "node:test";
import assert from "node:assert/strict";

import User from "../../src/modules/users/models/user.model.js";

import {
  createUserSchema,
  createAdministrativeUserSchema,
} from "../../src/modules/users/validators/user.validator.js";

const validUser = {
  firstName: "Test",
  lastName: "Employee",
  email: "capacity-test@example.test",
  password: "A-strong-test-password-123",
  employeeId: "CAPACITY-TEST",
  departmentId: null,
  designation: "Software Developer",
};

test("defaults omitted weekly capacity to 40 hours", () => {
  const result = createUserSchema.safeParse(validUser);

  assert.equal(result.success, true);

  if (result.success) {
    assert.equal(result.data.weeklyCapacityHours, 40);
  }
});

test("accepts positive weekly capacity up to 168 hours", () => {
  for (const capacity of [0.5, 1, 40, 168]) {
    const result = createUserSchema.safeParse({
      ...validUser,
      weeklyCapacityHours: capacity,
    });

    assert.equal(
      result.success,
      true,
      `Expected ${capacity} hours to be accepted`,
    );
  }
});

test("rejects zero and negative weekly capacity", () => {
  for (const capacity of [0, -1, -0.5]) {
    const result = createUserSchema.safeParse({
      ...validUser,
      weeklyCapacityHours: capacity,
    });

    assert.equal(
      result.success,
      false,
      `Expected ${capacity} hours to be rejected`,
    );
  }
});

test("rejects non-finite and excessive weekly capacity", () => {
  for (const capacity of [NaN, Infinity, -Infinity, 168.1, 200]) {
    const result = createUserSchema.safeParse({
      ...validUser,
      weeklyCapacityHours: capacity,
    });

    assert.equal(
      result.success,
      false,
      `Expected ${capacity} hours to be rejected`,
    );
  }
});

test("administrative user creation uses the same positive capacity rule", () => {
  const base = {
    ...validUser,
    role: "DEVELOPER" as const,
  };

  assert.equal(
    createAdministrativeUserSchema.safeParse({
      ...base,
      weeklyCapacityHours: 40,
    }).success,
    true,
  );

  assert.equal(
    createAdministrativeUserSchema.safeParse({
      ...base,
      weeklyCapacityHours: 0,
    }).success,
    false,
  );
});

test("Mongoose user model rejects zero and negative weekly capacity", () => {
  for (const capacity of [0, -1]) {
    const user = new User({
      ...validUser,
      passwordHash: "test-password-hash",
      role: "DEVELOPER",
      accountStatus: "ACTIVE",
      employmentStatus: "ACTIVE",
      weeklyCapacityHours: capacity,
    });

    const error = user.validateSync();

    assert.ok(
      error?.errors.weeklyCapacityHours,
      `Expected ${capacity} hours to fail Mongoose validation`,
    );
  }
});

test("Mongoose user model accepts positive weekly capacity", () => {
  const user = new User({
    ...validUser,
    passwordHash: "test-password-hash",
    role: "DEVELOPER",
    accountStatus: "ACTIVE",
    employmentStatus: "ACTIVE",
    weeklyCapacityHours: 40,
  });

  const error = user.validateSync();

  assert.equal(error?.errors.weeklyCapacityHours, undefined);
});
