
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import {
  ProjectPermission,
} from '../../src/modules/projects/models/project-permission.model.js';

import {
  canManageProjectPermissions,
  isProjectPermissionAllowedForRecipient,
} from '../../src/modules/projects/policies/project-permission.policy.js';

import {
  grantProjectPermissionSchema,
  revokeProjectPermissionSchema,
} from '../../src/modules/projects/validators/project-permission.validator.js';

test('SUPER_ADMIN can manage project permissions', () => {
  assert.equal(
    canManageProjectPermissions(UserRole.SUPER_ADMIN),
    true,
  );
});

test('ADMIN can manage project permissions', () => {
  assert.equal(
    canManageProjectPermissions(UserRole.ADMIN),
    true,
  );
});

test('MINI_ADMIN cannot manage project permissions', () => {
  assert.equal(
    canManageProjectPermissions(UserRole.MINI_ADMIN),
    false,
  );
});

test('RESOURCE_MANAGER cannot manage project permissions', () => {
  assert.equal(
    canManageProjectPermissions(UserRole.RESOURCE_MANAGER),
    false,
  );
});

test('DEVELOPER cannot manage project permissions', () => {
  assert.equal(
    canManageProjectPermissions(UserRole.DEVELOPER),
    false,
  );
});

test('STAKEHOLDER cannot manage project permissions', () => {
  assert.equal(
    canManageProjectPermissions(UserRole.STAKEHOLDER),
    false,
  );
});

test('MINI_ADMIN can receive all approved project permissions', () => {
  const permissions = Object.values(ProjectPermission);

  for (const permission of permissions) {
    assert.equal(
      isProjectPermissionAllowedForRecipient(
        UserRole.MINI_ADMIN,
        permission,
      ),
      true,
    );
  }
});

test('STAKEHOLDER can receive VIEW_PROJECT', () => {
  assert.equal(
    isProjectPermissionAllowedForRecipient(
      UserRole.STAKEHOLDER,
      ProjectPermission.VIEW_PROJECT,
    ),
    true,
  );
});

test('STAKEHOLDER cannot receive UPDATE_PROJECT_DETAILS', () => {
  assert.equal(
    isProjectPermissionAllowedForRecipient(
      UserRole.STAKEHOLDER,
      ProjectPermission.UPDATE_PROJECT_DETAILS,
    ),
    false,
  );
});

test('STAKEHOLDER cannot receive UPDATE_PROJECT_PROGRESS', () => {
  assert.equal(
    isProjectPermissionAllowedForRecipient(
      UserRole.STAKEHOLDER,
      ProjectPermission.UPDATE_PROJECT_PROGRESS,
    ),
    false,
  );
});

test('STAKEHOLDER cannot receive MANAGE_PROJECT_MEMBERS', () => {
  assert.equal(
    isProjectPermissionAllowedForRecipient(
      UserRole.STAKEHOLDER,
      ProjectPermission.MANAGE_PROJECT_MEMBERS,
    ),
    false,
  );
});

test('DEVELOPER cannot receive delegated administrative permissions', () => {
  assert.equal(
    isProjectPermissionAllowedForRecipient(
      UserRole.DEVELOPER,
      ProjectPermission.MANAGE_PROJECT_MEMBERS,
    ),
    false,
  );
});

test('RESOURCE_MANAGER cannot receive delegated administrative permissions', () => {
  assert.equal(
    isProjectPermissionAllowedForRecipient(
      UserRole.RESOURCE_MANAGER,
      ProjectPermission.UPDATE_PROJECT_DETAILS,
    ),
    false,
  );
});


test('MINI_ADMIN can receive APPROVE_TASKS', () => {
  assert.equal(
    isProjectPermissionAllowedForRecipient(
      UserRole.MINI_ADMIN,
      ProjectPermission.APPROVE_TASKS,
    ),
    true,
  );
});

test('STAKEHOLDER cannot receive APPROVE_TASKS', () => {
  assert.equal(
    isProjectPermissionAllowedForRecipient(
      UserRole.STAKEHOLDER,
      ProjectPermission.APPROVE_TASKS,
    ),
    false,
  );
});

test('grant validator accepts APPROVE_TASKS', () => {
  const result = grantProjectPermissionSchema.safeParse({
    userId: '507f1f77bcf86cd799439011',
    permission: 'APPROVE_TASKS',
  });

  assert.equal(result.success, true);
});

test('revoke validator accepts APPROVE_TASKS', () => {
  const result = revokeProjectPermissionSchema.safeParse({
    permission: 'APPROVE_TASKS',
    revocationReason: 'Approval responsibility changed.',
  });

  assert.equal(result.success, true);
});
