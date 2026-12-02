import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import {
  authorizeResourceProfile,
} from '../../src/modules/users/policies/resource-profile.policy.js';

import type {
  ResourceProfileActor,
} from '../../src/modules/users/policies/resource-profile.policy.js';

import {
  ManagerScope,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

const departmentA = new mongoose.Types.ObjectId();
const departmentB = new mongoose.Types.ObjectId();

const developerId = new mongoose.Types.ObjectId().toString();
const anotherUserId = new mongoose.Types.ObjectId().toString();

const createActor = (
  overrides: Partial<ResourceProfileActor>,
): ResourceProfileActor => ({
  id: new mongoose.Types.ObjectId().toString(),
  role: UserRole.SUPER_ADMIN,
  departmentId: null,
  ...overrides,
});

const createTarget = (
  overrides: {
    _id?: mongoose.Types.ObjectId | string;
    departmentId?: mongoose.Types.ObjectId | string | null;
  } = {},
) => ({
  _id: overrides._id ?? new mongoose.Types.ObjectId(),
  departmentId: overrides.departmentId ?? departmentA,
});

test('SUPER_ADMIN can view and update profiles across departments', () => {
  const actor = createActor({ role: UserRole.SUPER_ADMIN });

  for (const action of ['VIEW', 'UPDATE'] as const) {
    assert.doesNotThrow(() =>
      authorizeResourceProfile(actor, createTarget({ departmentId: departmentA }), action),
    );

    assert.doesNotThrow(() =>
      authorizeResourceProfile(actor, createTarget({ departmentId: departmentB }), action),
    );
  }
});

test('ADMIN can view and update profiles across departments', () => {
  const actor = createActor({ role: UserRole.ADMIN });

  for (const action of ['VIEW', 'UPDATE'] as const) {
    assert.doesNotThrow(() =>
      authorizeResourceProfile(actor, createTarget({ departmentId: departmentA }), action),
    );

    assert.doesNotThrow(() =>
      authorizeResourceProfile(actor, createTarget({ departmentId: departmentB }), action),
    );
  }
});

test('CENTRAL RESOURCE_MANAGER can access profiles across departments', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.CENTRAL,
    departmentId: null,
  });

  for (const action of ['VIEW', 'UPDATE'] as const) {
    assert.doesNotThrow(() =>
      authorizeResourceProfile(actor, createTarget({ departmentId: departmentA }), action),
    );

    assert.doesNotThrow(() =>
      authorizeResourceProfile(actor, createTarget({ departmentId: departmentB }), action),
    );
  }
});

test('CENTRAL RESOURCE_MANAGER with a department is denied', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.CENTRAL,
    departmentId: departmentA,
  });

  assert.throws(
    () => authorizeResourceProfile(actor, createTarget(), 'VIEW'),
    /must not belong to a department/,
  );
});

test('DEPARTMENTAL RESOURCE_MANAGER can access profiles in own department', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.DEPARTMENTAL,
    departmentId: departmentA,
  });

  for (const action of ['VIEW', 'UPDATE'] as const) {
    assert.doesNotThrow(() =>
      authorizeResourceProfile(actor, createTarget({ departmentId: departmentA }), action),
    );
  }
});

test('DEPARTMENTAL RESOURCE_MANAGER cannot access another department', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.DEPARTMENTAL,
    departmentId: departmentA,
  });

  assert.throws(
    () => authorizeResourceProfile(actor, createTarget({ departmentId: departmentB }), 'VIEW'),
    /within your department/,
  );
});

test('DEPARTMENTAL RESOURCE_MANAGER without a department is denied', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.DEPARTMENTAL,
    departmentId: null,
  });

  assert.throws(
    () => authorizeResourceProfile(actor, createTarget(), 'VIEW'),
    /must belong to a department/,
  );
});

test('RESOURCE_MANAGER without a valid scope is denied', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    departmentId: null,
    managerScope: undefined,
  });

  assert.throws(
    () => authorizeResourceProfile(actor, createTarget(), 'VIEW'),
    /not authorized/,
  );
});

test('DEVELOPER can view and update their own profile', () => {
  const actor = createActor({
    id: developerId,
    role: UserRole.DEVELOPER,
  });

  for (const action of ['VIEW', 'UPDATE'] as const) {
    assert.doesNotThrow(() =>
      authorizeResourceProfile(actor, createTarget({ _id: developerId }), action),
    );
  }
});

test('DEVELOPER cannot access another user profile', () => {
  const actor = createActor({
    id: developerId,
    role: UserRole.DEVELOPER,
  });

  assert.throws(
    () =>
      authorizeResourceProfile(
        actor,
        createTarget({ _id: anotherUserId }),
        'VIEW',
      ),
    /only access your own professional profile/,
  );
});

test('MINI_ADMIN cannot access professional profiles', () => {
  const actor = createActor({ role: UserRole.MINI_ADMIN });

  assert.throws(
    () => authorizeResourceProfile(actor, createTarget(), 'VIEW'),
    /not authorized/,
  );
});

test('STAKEHOLDER cannot access professional profiles', () => {
  const actor = createActor({ role: UserRole.STAKEHOLDER });

  assert.throws(
    () => authorizeResourceProfile(actor, createTarget(), 'VIEW'),
    /not authorized/,
  );
});
