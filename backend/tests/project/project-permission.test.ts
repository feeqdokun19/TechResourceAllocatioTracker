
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

test('MINI_ADMIN can receive all four approved project permissions', () => {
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
