import test from "node:test";
import assert from "node:assert/strict";

import {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from "../../src/modules/users/models/user.model.js";

import {
  listManagedAccountsSchema,
} from "../../src/modules/users/validators/account-directory.validator.js";

test("applies default pagination", () => {
  const result = listManagedAccountsSchema.safeParse({});

  assert.equal(result.success, true);

  if (!result.success) return;

  assert.deepEqual(result.data, {
    page: 1,
    limit: 20,
  });
});

test("accepts and coerces pagination values", () => {
  const result = listManagedAccountsSchema.safeParse({
    page: "2",
    limit: "50",
  });

  assert.equal(result.success, true);

  if (!result.success) return;

  assert.equal(result.data.page, 2);
  assert.equal(result.data.limit, 50);
});

test("accepts a trimmed search term", () => {
  const result = listManagedAccountsSchema.safeParse({
    search: "  developer@example.test  ",
  });

  assert.equal(result.success, true);

  if (!result.success) return;

  assert.equal(result.data.search, "developer@example.test");
});

test("rejects empty and excessively long search terms", () => {
  assert.equal(
    listManagedAccountsSchema.safeParse({ search: "   " }).success,
    false,
  );

  assert.equal(
    listManagedAccountsSchema.safeParse({
      search: "a".repeat(101),
    }).success,
    false,
  );
});

test("accepts every supported account and employment status", () => {
  for (const accountStatus of Object.values(AccountStatus)) {
    assert.equal(
      listManagedAccountsSchema.safeParse({ accountStatus }).success,
      true,
    );
  }

  for (const employmentStatus of Object.values(EmploymentStatus)) {
    assert.equal(
      listManagedAccountsSchema.safeParse({ employmentStatus }).success,
      true,
    );
  }
});

test("accepts valid user roles", () => {
  for (const role of Object.values(UserRole)) {
    assert.equal(
      listManagedAccountsSchema.safeParse({ role }).success,
      true,
    );
  }
});

test("rejects invalid role and status filters", () => {
  for (const input of [
    { role: "UNKNOWN_ROLE" },
    { accountStatus: "UNKNOWN_STATUS" },
    { employmentStatus: "UNKNOWN_STATUS" },
  ]) {
    assert.equal(listManagedAccountsSchema.safeParse(input).success, false);
  }
});

test("rejects invalid pagination values", () => {
  for (const input of [
    { page: "0" },
    { page: "-1" },
    { page: "1.5" },
    { limit: "0" },
    { limit: "101" },
  ]) {
    assert.equal(listManagedAccountsSchema.safeParse(input).success, false);
  }
});

test("rejects unknown query parameters", () => {
  assert.equal(
    listManagedAccountsSchema.safeParse({
      unexpected: "value",
    }).success,
    false,
  );
});
