import assert from "node:assert/strict";
import test from "node:test";

import {
  departmentUtilisationReportSchema,
  employeeUtilisationReportSchema,
} from "../../src/modules/reports/validators/report.validator.js";

const validInput = {
  startDate: "2026-12-01",
  endDate: "2026-12-31",
};

test("accepts a valid report period and applies pagination defaults", () => {
  const result = employeeUtilisationReportSchema.parse(validInput);

  assert.equal(result.startDate, "2026-12-01");
  assert.equal(result.endDate, "2026-12-31");
  assert.equal(result.page, 1);
  assert.equal(result.limit, 20);
});

test("accepts a valid leap-year calendar date", () => {
  const result = employeeUtilisationReportSchema.safeParse({
    startDate: "2024-02-29",
    endDate: "2024-03-01",
  });

  assert.equal(result.success, true);
});

test("rejects an impossible calendar date", () => {
  const result = employeeUtilisationReportSchema.safeParse({
    startDate: "2026-02-29",
    endDate: "2026-03-01",
  });

  assert.equal(result.success, false);
});

test("rejects dates that do not use YYYY-MM-DD format", () => {
  const result = employeeUtilisationReportSchema.safeParse({
    startDate: "01-12-2026",
    endDate: "2026-12-31",
  });

  assert.equal(result.success, false);
});

test("rejects an end date earlier than the start date", () => {
  const result = employeeUtilisationReportSchema.safeParse({
    startDate: "2026-12-20",
    endDate: "2026-12-01",
  });

  assert.equal(result.success, false);
});

test("accepts a valid department ID", () => {
  const result = employeeUtilisationReportSchema.safeParse({
    ...validInput,
    departmentId: "507f1f77bcf86cd799439011",
  });

  assert.equal(result.success, true);
});

test("rejects an invalid department ID", () => {
  const result = employeeUtilisationReportSchema.safeParse({
    ...validInput,
    departmentId: "not-a-valid-id",
  });

  assert.equal(result.success, false);
});

test("coerces valid pagination values to numbers", () => {
  const result = employeeUtilisationReportSchema.parse({
    ...validInput,
    page: "2",
    limit: "50",
  });

  assert.equal(result.page, 2);
  assert.equal(result.limit, 50);
});

test("rejects pagination values outside the allowed range", () => {
  for (const input of [
    { ...validInput, page: "0" },
    { ...validInput, limit: "0" },
    { ...validInput, limit: "101" },
  ]) {
    assert.equal(
      employeeUtilisationReportSchema.safeParse(input).success,
      false,
    );
  }
});

test("rejects unknown query parameters", () => {
  const result = employeeUtilisationReportSchema.safeParse({
    ...validInput,
    unexpected: "value",
  });

  assert.equal(result.success, false);
});

test("trims the search term", () => {
  const result = employeeUtilisationReportSchema.parse({
    ...validInput,
    search: "  Taofeeq  ",
  });

  assert.equal(result.search, "Taofeeq");
});

test("rejects an empty search term", () => {
  const result = employeeUtilisationReportSchema.safeParse({
    ...validInput,
    search: "   ",
  });

  assert.equal(result.success, false);
});

test("rejects search terms longer than 100 characters", () => {
  const result = employeeUtilisationReportSchema.safeParse({
    ...validInput,
    search: "a".repeat(101),
  });

  assert.equal(result.success, false);
});

const validDepartmentInput = {
  startDate: "2026-12-01",
  endDate: "2026-12-31",
};

test("accepts a valid department report period without a department filter", () => {
  const result = departmentUtilisationReportSchema.parse(validDepartmentInput);

  assert.equal(result.startDate, "2026-12-01");
  assert.equal(result.endDate, "2026-12-31");
  assert.equal(result.departmentId, undefined);
});

test("accepts a valid department report period with a department ID", () => {
  const result = departmentUtilisationReportSchema.safeParse({
    ...validDepartmentInput,
    departmentId: "507f1f77bcf86cd799439011",
  });

  assert.equal(result.success, true);
});

test("rejects a department report with a missing start date", () => {
  const result = departmentUtilisationReportSchema.safeParse({
    endDate: "2026-12-31",
  });

  assert.equal(result.success, false);
});

test("rejects an impossible calendar date in a department report", () => {
  const result = departmentUtilisationReportSchema.safeParse({
    startDate: "2026-02-29",
    endDate: "2026-03-01",
  });

  assert.equal(result.success, false);
});

test("rejects a department report date outside YYYY-MM-DD format", () => {
  const result = departmentUtilisationReportSchema.safeParse({
    startDate: "01-12-2026",
    endDate: "2026-12-31",
  });

  assert.equal(result.success, false);
});

test("rejects an end date earlier than the start date in a department report", () => {
  const result = departmentUtilisationReportSchema.safeParse({
    startDate: "2026-12-20",
    endDate: "2026-12-01",
  });

  assert.equal(result.success, false);
});

test("rejects an invalid department ID in a department report", () => {
  const result = departmentUtilisationReportSchema.safeParse({
    ...validDepartmentInput,
    departmentId: "invalid-id",
  });

  assert.equal(result.success, false);
});

test("rejects unknown query parameters in a department report", () => {
  const result = departmentUtilisationReportSchema.safeParse({
    ...validDepartmentInput,
    search: "Engineering",
  });

  assert.equal(result.success, false);
});
