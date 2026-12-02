
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import {
  authorizeResourceAllocation,
  ResourceAllocationActor,
} from '../../src/modules/resources/policies/resource-allocation.policy.js';

import {
  ManagerScope,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

const departmentA = new mongoose.Types.ObjectId();
const departmentB = new mongoose.Types.ObjectId();

const createActor = (
  overrides: Partial<ResourceAllocationActor>,
): ResourceAllocationActor => ({
  id: new mongoose.Types.ObjectId().toString(),
  role: UserRole.SUPER_ADMIN,
  departmentId: null,
  ...overrides,
});

test('SUPER_ADMIN can allocate resources across departments', () => {
  const actor = createActor({
    role: UserRole.SUPER_ADMIN,
  });

  assert.doesNotThrow(() =>
    authorizeResourceAllocation(actor, {
      departmentId: departmentA,
    }),
  );

  assert.doesNotThrow(() =>
    authorizeResourceAllocation(actor, {
      departmentId: departmentB,
    }),
  );
});

test('ADMIN can allocate resources across departments', () => {
  const actor = createActor({
    role: UserRole.ADMIN,
  });

  assert.doesNotThrow(() =>
    authorizeResourceAllocation(actor, {
      departmentId: departmentA,
    }),
  );

  assert.doesNotThrow(() =>
    authorizeResourceAllocation(actor, {
      departmentId: departmentB,
    }),
  );
});

test('CENTRAL RESOURCE_MANAGER can allocate across departments', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.CENTRAL,
    departmentId: null,
  });

  assert.doesNotThrow(() =>
    authorizeResourceAllocation(actor, {
      departmentId: departmentA,
    }),
  );

  assert.doesNotThrow(() =>
    authorizeResourceAllocation(actor, {
      departmentId: departmentB,
    }),
  );
});

test('CENTRAL RESOURCE_MANAGER with a department is denied', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.CENTRAL,
    departmentId: departmentA,
  });

  assert.throws(
    () =>
      authorizeResourceAllocation(actor, {
        departmentId: departmentA,
      }),
    /CENTRAL RESOURCE_MANAGER must not belong to a department/
  );
});

test('DEPARTMENTAL RESOURCE_MANAGER can allocate within own department', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.DEPARTMENTAL,
    departmentId: departmentA,
  });

  assert.doesNotThrow(() =>
    authorizeResourceAllocation(actor, {
      departmentId: departmentA,
    }),
  );
});

test('DEPARTMENTAL RESOURCE_MANAGER cannot allocate outside own department', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.DEPARTMENTAL,
    departmentId: departmentA,
  });

  assert.throws(
    () =>
      authorizeResourceAllocation(actor, {
        departmentId: departmentB,
      }),
    /can only manage allocations within their department/
  );
});

test('DEPARTMENTAL RESOURCE_MANAGER without a department is denied', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.DEPARTMENTAL,
    departmentId: null,
  });

  assert.throws(
    () =>
      authorizeResourceAllocation(actor, {
        departmentId: departmentA,
      }),
    /DEPARTMENTAL RESOURCE_MANAGER must belong to a department/
  );
});

test('RESOURCE_MANAGER without a valid scope is denied', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    departmentId: null,
    managerScope: undefined,
  });

  assert.throws(
    () =>
      authorizeResourceAllocation(actor, {
        departmentId: departmentA,
      }),
    /valid manager scope/,
  );
});

test('MINI_ADMIN cannot directly manage resource allocations', () => {
  const actor = createActor({
    role: UserRole.MINI_ADMIN,
  });

  assert.throws(
    () =>
      authorizeResourceAllocation(actor, {
        departmentId: departmentA,
      }),
    /not authorised/,
  );
});

test('DEVELOPER cannot directly manage resource allocations', () => {
  const actor = createActor({
    role: UserRole.DEVELOPER,
  });

  assert.throws(
    () =>
      authorizeResourceAllocation(actor, {
        departmentId: departmentA,
      }),
    /not authorised/,
  );
});

test('STAKEHOLDER cannot directly manage resource allocations', () => {
  const actor = createActor({
    role: UserRole.STAKEHOLDER,
  });

  assert.throws(
    () =>
      authorizeResourceAllocation(actor, {
        departmentId: departmentA,
      }),
    /not authorised/,
  );
});
