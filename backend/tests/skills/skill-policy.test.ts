
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import {
  authorizeSkillAction,
} from '../../src/modules/skills/policies/skill.policy.js';

import type {
  SkillActor,
} from '../../src/modules/skills/policies/skill.policy.js';

import {
  ManagerScope,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

const departmentA = new mongoose.Types.ObjectId();
const departmentB = new mongoose.Types.ObjectId();

const employeeId = new mongoose.Types.ObjectId().toString();
const anotherUserId = new mongoose.Types.ObjectId().toString();

const createActor = (
  overrides: Partial<SkillActor> = {},
): SkillActor => ({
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

test('SUPER_ADMIN can manage catalogue and employee skills across departments', () => {
  const actor = createActor({
    role: UserRole.SUPER_ADMIN,
  });

  assert.doesNotThrow(() =>
    authorizeSkillAction(actor, null, 'MANAGE_CATALOGUE'),
  );

  for (const departmentId of [departmentA, departmentB]) {
    for (const action of ['VIEW', 'MANAGE', 'VERIFY'] as const) {
      assert.doesNotThrow(() =>
        authorizeSkillAction(
          actor,
          createTarget({ departmentId }),
          action,
        ),
      );
    }
  }
});

test('ADMIN can manage catalogue and employee skills across departments', () => {
  const actor = createActor({
    role: UserRole.ADMIN,
  });

  assert.doesNotThrow(() =>
    authorizeSkillAction(actor, null, 'MANAGE_CATALOGUE'),
  );

  for (const departmentId of [departmentA, departmentB]) {
    for (const action of ['VIEW', 'MANAGE', 'VERIFY'] as const) {
      assert.doesNotThrow(() =>
        authorizeSkillAction(
          actor,
          createTarget({ departmentId }),
          action,
        ),
      );
    }
  }
});

test('CENTRAL RESOURCE_MANAGER can manage catalogue and skills across departments', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.CENTRAL,
    departmentId: null,
  });

  assert.doesNotThrow(() =>
    authorizeSkillAction(actor, null, 'MANAGE_CATALOGUE'),
  );

  for (const departmentId of [departmentA, departmentB]) {
    for (const action of ['VIEW', 'MANAGE', 'VERIFY'] as const) {
      assert.doesNotThrow(() =>
        authorizeSkillAction(
          actor,
          createTarget({ departmentId }),
          action,
        ),
      );
    }
  }
});

test('CENTRAL RESOURCE_MANAGER with a department is denied', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.CENTRAL,
    departmentId: departmentA,
  });

  assert.throws(
    () =>
      authorizeSkillAction(
        actor,
        createTarget(),
        'MANAGE',
      ),
    /must not belong to a department/,
  );

  assert.throws(
    () => authorizeSkillAction(actor, null, 'MANAGE_CATALOGUE'),
    /not authorized to manage the skill catalogue/,
  );
});

test('DEPARTMENTAL RESOURCE_MANAGER can manage skills within own department', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.DEPARTMENTAL,
    departmentId: departmentA,
  });

  for (const action of ['VIEW', 'MANAGE', 'VERIFY'] as const) {
    assert.doesNotThrow(() =>
      authorizeSkillAction(
        actor,
        createTarget({ departmentId: departmentA }),
        action,
      ),
    );
  }
});

test('DEPARTMENTAL RESOURCE_MANAGER cannot manage skills in another department', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.DEPARTMENTAL,
    departmentId: departmentA,
  });

  assert.throws(
    () =>
      authorizeSkillAction(
        actor,
        createTarget({ departmentId: departmentB }),
        'VIEW',
      ),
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
    () =>
      authorizeSkillAction(actor, createTarget(), 'MANAGE'),
    /must belong to a department/,
  );
});

test('RESOURCE_MANAGER without a valid scope is denied', () => {
  const actor = createActor({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: undefined,
    departmentId: null,
  });

  assert.throws(
    () =>
      authorizeSkillAction(actor, createTarget(), 'VIEW'),
    /valid management scope/,
  );
});

test('DEPARTMENTAL RESOURCE_MANAGER can manage own skills within own department', () => {
  const actor = createActor({
    id: employeeId,
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.DEPARTMENTAL,
    departmentId: departmentA,
  });

  assert.doesNotThrow(() =>
    authorizeSkillAction(
      actor,
      createTarget({
        _id: employeeId,
        departmentId: departmentA,
      }),
      'MANAGE',
    ),
  );
});

test('DEVELOPER can view and manage own skills', () => {
  const actor = createActor({
    id: employeeId,
    role: UserRole.DEVELOPER,
  });

  for (const action of ['VIEW', 'MANAGE'] as const) {
    assert.doesNotThrow(() =>
      authorizeSkillAction(
        actor,
        createTarget({ _id: employeeId }),
        action,
      ),
    );
  }
});

test('DEVELOPER cannot manage another employee skills', () => {
  const actor = createActor({
    id: employeeId,
    role: UserRole.DEVELOPER,
  });

  assert.throws(
    () =>
      authorizeSkillAction(
        actor,
        createTarget({ _id: anotherUserId }),
        'MANAGE',
      ),
    /only access and manage your own skills/,
  );
});

test('MINI_ADMIN can view and manage own skills', () => {
  const actor = createActor({
    id: employeeId,
    role: UserRole.MINI_ADMIN,
  });

  for (const action of ['VIEW', 'MANAGE'] as const) {
    assert.doesNotThrow(() =>
      authorizeSkillAction(
        actor,
        createTarget({ _id: employeeId }),
        action,
      ),
    );
  }
});

test('MINI_ADMIN cannot manage another employee skills', () => {
  const actor = createActor({
    id: employeeId,
    role: UserRole.MINI_ADMIN,
  });

  assert.throws(
    () =>
      authorizeSkillAction(
        actor,
        createTarget({ _id: anotherUserId }),
        'MANAGE',
      ),
    /only access and manage your own skills/,
  );
});

test('DEVELOPER and MINI_ADMIN cannot verify employee skills', () => {
  for (const role of [UserRole.DEVELOPER, UserRole.MINI_ADMIN]) {
    const actor = createActor({
      id: employeeId,
      role,
    });

    assert.throws(
      () =>
        authorizeSkillAction(
          actor,
          createTarget({ _id: anotherUserId }),
          'VERIFY',
        ),
      /not authorized to verify or reject/,
    );
  }
});

test('Managers cannot verify or reject their own skills', () => {
  const actors = [
    createActor({
      id: employeeId,
      role: UserRole.SUPER_ADMIN,
    }),
    createActor({
      id: employeeId,
      role: UserRole.ADMIN,
    }),
    createActor({
      id: employeeId,
      role: UserRole.RESOURCE_MANAGER,
      managerScope: ManagerScope.CENTRAL,
      departmentId: null,
    }),
    createActor({
      id: employeeId,
      role: UserRole.RESOURCE_MANAGER,
      managerScope: ManagerScope.DEPARTMENTAL,
      departmentId: departmentA,
    }),
  ];

  for (const actor of actors) {
    assert.throws(
      () =>
        authorizeSkillAction(
          actor,
          createTarget({
            _id: employeeId,
            departmentId: departmentA,
          }),
          'VERIFY',
        ),
      /cannot verify or reject your own skills/,
    );
  }
});

test('STAKEHOLDER cannot access or manage employee skills', () => {
  const actor = createActor({
    role: UserRole.STAKEHOLDER,
  });

  for (const action of ['VIEW', 'MANAGE', 'VERIFY'] as const) {
    assert.throws(
      () =>
        authorizeSkillAction(
          actor,
          createTarget(),
          action,
        ),
      /not authorized to access employee skills/,
    );
  }
});

test('STAKEHOLDER cannot manage the skill catalogue', () => {
  const actor = createActor({
    role: UserRole.STAKEHOLDER,
  });

  assert.throws(
    () =>
      authorizeSkillAction(actor, null, 'MANAGE_CATALOGUE'),
    /not authorized to manage the skill catalogue/,
  );
});

test('Employee skill actions require a target employee', () => {
  const actor = createActor({
    role: UserRole.DEVELOPER,
  });

  for (const action of ['VIEW', 'MANAGE', 'VERIFY'] as const) {
    assert.throws(
      () => authorizeSkillAction(actor, null, action),
      /target employee is required/,
    );
  }
});
