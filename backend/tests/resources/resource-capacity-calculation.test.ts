import test from "node:test";
import assert from "node:assert/strict";

import { calculateMaximumConcurrentAllocation } from "../../src/modules/resources/services/resource-capacity.service.js";

const requestedStart = new Date("2026-12-01T00:00:00.000Z");
const requestedEnd = new Date("2026-12-31T23:59:59.999Z");

const allocation = (
  allocatedHours: number,
  startDate: string,
  endDate: string,
) => ({
  allocatedHours,
  startDate: new Date(startDate),
  endDate: new Date(endDate),
});

test("returns zero when there are no allocations", () => {
  assert.equal(
    calculateMaximumConcurrentAllocation([], requestedStart, requestedEnd),
    0,
  );
});

test("calculates the maximum concurrent hours across overlapping allocations", () => {
  const allocations = [
    allocation(20, "2026-12-01T00:00:00.000Z", "2026-12-10T23:59:59.999Z"),
    allocation(15, "2026-12-05T00:00:00.000Z", "2026-12-15T23:59:59.999Z"),
    allocation(10, "2026-12-11T00:00:00.000Z", "2026-12-20T23:59:59.999Z"),
  ];

  assert.equal(
    calculateMaximumConcurrentAllocation(
      allocations,
      requestedStart,
      requestedEnd,
    ),
    35,
  );
});

test("does not combine allocations that meet at adjacent date boundaries", () => {
  const allocations = [
    allocation(30, "2026-12-01T00:00:00.000Z", "2026-12-10T23:59:59.999Z"),
    allocation(25, "2026-12-11T00:00:00.000Z", "2026-12-20T23:59:59.999Z"),
  ];

  assert.equal(
    calculateMaximumConcurrentAllocation(
      allocations,
      requestedStart,
      requestedEnd,
    ),
    30,
  );
});

test("clips allocations that begin before the requested reporting period", () => {
  const allocations = [
    allocation(20, "2026-11-01T00:00:00.000Z", "2026-12-05T23:59:59.999Z"),
    allocation(15, "2026-12-03T00:00:00.000Z", "2026-12-10T23:59:59.999Z"),
  ];

  assert.equal(
    calculateMaximumConcurrentAllocation(
      allocations,
      requestedStart,
      requestedEnd,
    ),
    35,
  );
});

test("clips allocations that end after the requested reporting period", () => {
  const allocations = [
    allocation(20, "2026-12-20T00:00:00.000Z", "2027-01-15T23:59:59.999Z"),
    allocation(15, "2026-12-25T00:00:00.000Z", "2027-01-10T23:59:59.999Z"),
  ];

  assert.equal(
    calculateMaximumConcurrentAllocation(
      allocations,
      requestedStart,
      requestedEnd,
    ),
    35,
  );
});

test("ignores allocations completely outside the requested reporting period", () => {
  const allocations = [
    allocation(50, "2026-11-01T00:00:00.000Z", "2026-11-30T23:59:59.999Z"),
    allocation(60, "2027-01-01T00:00:00.000Z", "2027-01-31T23:59:59.999Z"),
  ];

  assert.equal(
    calculateMaximumConcurrentAllocation(
      allocations,
      requestedStart,
      requestedEnd,
    ),
    0,
  );
});

test("processes allocation endings before new starts at the same timestamp", () => {
  const boundary = "2026-12-11T00:00:00.000Z";

  const allocations = [
    allocation(40, "2026-12-01T00:00:00.000Z", "2026-12-10T23:59:59.999Z"),
    allocation(35, boundary, "2026-12-20T23:59:59.999Z"),
  ];

  assert.equal(
    calculateMaximumConcurrentAllocation(
      allocations,
      requestedStart,
      requestedEnd,
    ),
    40,
  );
});

test("includes allocations that overlap the exact reporting boundaries", () => {
  const allocations = [
    allocation(10, "2026-11-30T23:59:59.999Z", "2026-12-01T00:00:00.000Z"),
    allocation(15, "2026-12-31T23:59:59.999Z", "2027-01-01T00:00:00.000Z"),
  ];

  assert.equal(
    calculateMaximumConcurrentAllocation(
      allocations,
      requestedStart,
      requestedEnd,
    ),
    15,
  );
});
