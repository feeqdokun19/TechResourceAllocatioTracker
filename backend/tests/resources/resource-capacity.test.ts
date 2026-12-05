import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import ResourceAllocation, {
  ResourceAllocationStatus,
} from '../../src/modules/resources/models/resource-allocation.model.js';

import {
  getResourceCapacitySummary,
  assertResourceCapacityAvailable,
} from '../../src/modules/resources/services/resource-capacity.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let developerId: mongoose.Types.ObjectId;

const createAllocation = async (
  allocatedHours: number,
  startDate: string,
  endDate: string,
  status = ResourceAllocationStatus.ACTIVE,
) => {
  return ResourceAllocation.create({
    userId: developerId,
    projectId: new mongoose.Types.ObjectId(),
    allocatedHours,
    startDate: new Date(startDate),
    endDate: new Date(endDate),
    status,
    createdBy: new mongoose.Types.ObjectId(),
  });
};

before(async () => {
  assert.ok(mongoUri, 'TRAT_TEST_MONGODB_URI must be configured.');

  const parsedUri = new URL(mongoUri);

  assert.equal(
    parsedUri.pathname.slice(1),
    TEST_DATABASE,
    'Tests must only use the dedicated test database.',
  );

  assert.equal(
    parsedUri.searchParams.get('replicaSet'),
    'rs0',
    'MongoDB replica set rs0 is required.',
  );

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  const developer = await User.create({
    firstName: 'Capacity',
    lastName: 'Test',
    email: 'capacity-developer@example.test',
    passwordHash: 'test-password-hash',
    employeeId: 'CAPACITY-DEV',
    role: UserRole.DEVELOPER,
    designation: 'Test Developer',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    weeklyCapacityHours: 40,
  });

  developerId = developer._id;

  await ResourceAllocation.init();
});

beforeEach(async () => {
  await ResourceAllocation.deleteMany({
    userId: developerId,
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

test('accepts an allocation within available weekly capacity', async () => {
  await createAllocation(
    20,
    '2026-12-01',
    '2026-12-31',
  );

  const summary = await getResourceCapacitySummary(
    developerId.toString(),
    new Date('2026-12-01'),
    new Date('2026-12-31'),
  );

  assert.equal(summary.weeklyCapacityHours, 40);
  assert.equal(summary.maximumAllocatedHours, 20);
  assert.equal(summary.minimumAvailableHours, 20);
  assert.equal(summary.isOverallocated, false);
});

test('rejects an allocation that exceeds weekly capacity', async () => {
  await createAllocation(
    30,
    '2026-12-01',
    '2026-12-31',
  );

  await assert.rejects(
    assertResourceCapacityAvailable(
      developerId.toString(),
      new Date('2026-12-01'),
      new Date('2026-12-31'),
      15,
    ),
    /capacity/i,
  );
});

test('accepts an allocation that reaches the exact capacity boundary', async () => {
  await createAllocation(
    25,
    '2026-12-01',
    '2026-12-31',
  );

  const summary = await assertResourceCapacityAvailable(
    developerId.toString(),
    new Date('2026-12-01'),
    new Date('2026-12-31'),
    15,
  );

  assert.equal(summary.maximumAllocatedHours, 25);
  assert.equal(summary.minimumAvailableHours, 15);
});

test('calculates maximum concurrent allocation across overlapping periods', async () => {
  await createAllocation(20, '2026-12-01', '2026-12-10');
  await createAllocation(15, '2026-12-05', '2026-12-15');
  await createAllocation(10, '2026-12-11', '2026-12-20');

  const summary = await getResourceCapacitySummary(
    developerId.toString(),
    new Date('2026-12-01'),
    new Date('2026-12-20'),
  );

  assert.equal(summary.maximumAllocatedHours, 35);
});

test('excludes released allocations from capacity calculations', async () => {
  await createAllocation(
    30,
    '2026-12-01',
    '2026-12-31',
    ResourceAllocationStatus.RELEASED,
  );

  const summary = await getResourceCapacitySummary(
    developerId.toString(),
    new Date('2026-12-01'),
    new Date('2026-12-31'),
  );

  assert.equal(summary.maximumAllocatedHours, 0);
  assert.equal(summary.minimumAvailableHours, 40);
});

test('excludes completed allocations from capacity calculations', async () => {
  await createAllocation(
    30,
    '2026-12-01',
    '2026-12-31',
    ResourceAllocationStatus.COMPLETED,
  );

  const summary = await getResourceCapacitySummary(
    developerId.toString(),
    new Date('2026-12-01'),
    new Date('2026-12-31'),
  );

  assert.equal(summary.maximumAllocatedHours, 0);
  assert.equal(summary.minimumAvailableHours, 40);
});

test('counts only allocations overlapping the requested period', async () => {
  await createAllocation(20, '2026-11-01', '2026-12-10');
  await createAllocation(15, '2027-01-01', '2027-01-10');

  const summary = await getResourceCapacitySummary(
    developerId.toString(),
    new Date('2026-12-01'),
    new Date('2026-12-31'),
  );

  assert.equal(summary.maximumAllocatedHours, 20);
});

test(
  'excludes the allocation being adjusted while counting other active allocations',
  async () => {
    const allocationBeingAdjusted = await createAllocation(
      25,
      '2026-12-01',
      '2026-12-31',
    );

    await createAllocation(
      10,
      '2026-12-01',
      '2026-12-31',
    );

    const summary = await getResourceCapacitySummary(
      developerId.toString(),
      new Date('2026-12-01'),
      new Date('2026-12-31'),
      undefined,
      allocationBeingAdjusted._id.toString(),
    );

    assert.equal(summary.maximumAllocatedHours, 10);
    assert.equal(summary.minimumAvailableHours, 30);
    assert.equal(summary.isOverallocated, false);
  },
);

test(
  'allows an adjustment up to remaining capacity after excluding the existing allocation',
  async () => {
    const allocationBeingAdjusted = await createAllocation(
      25,
      '2026-12-01',
      '2026-12-31',
    );

    await createAllocation(
      10,
      '2026-12-01',
      '2026-12-31',
    );

    const summary = await assertResourceCapacityAvailable(
      developerId.toString(),
      new Date('2026-12-01'),
      new Date('2026-12-31'),
      30,
      undefined,
      allocationBeingAdjusted._id.toString(),
    );

    assert.equal(summary.maximumAllocatedHours, 10);
    assert.equal(summary.minimumAvailableHours, 30);
  },
);

test(
  'does not add allocations from separate non-overlapping periods',
  async () => {
    await createAllocation(25, '2026-12-01', '2026-12-07');
    await createAllocation(25, '2026-12-15', '2026-12-21');

    const summary = await getResourceCapacitySummary(
      developerId.toString(),
      new Date('2026-12-01'),
      new Date('2026-12-31'),
    );

    assert.equal(summary.maximumAllocatedHours, 25);
    assert.equal(summary.minimumAvailableHours, 15);
    assert.equal(summary.isOverallocated, false);
  },
);

test(
  'does not combine allocations on consecutive non-overlapping calendar days',
  async () => {
    await createAllocation(
      25,
      '2026-12-01T00:00:00.000Z',
      '2026-12-07T23:59:59.999Z',
    );

    await createAllocation(
      25,
      '2026-12-08T00:00:00.000Z',
      '2026-12-14T23:59:59.999Z',
    );

    const summary = await getResourceCapacitySummary(
      developerId.toString(),
      new Date('2026-12-01'),
      new Date('2026-12-31'),
    );

    assert.equal(summary.maximumAllocatedHours, 25);
    assert.equal(summary.minimumAvailableHours, 15);
    assert.equal(summary.isOverallocated, false);
  },
);