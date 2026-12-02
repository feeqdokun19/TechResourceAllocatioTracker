
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  UserRole,
  ManagerScope,
} from '../../src/modules/users/models/user.model.js';


import {
  ProjectPermission,
} from '../../src/modules/projects/models/project-permission.model.js';

import {
  canViewProject,
  type ProjectAccessUser,
  type ProjectAccessResource,
} from '../../src/modules/projects/policies/project-access.policy.js';

const project: ProjectAccessResource = {
  departmentId: 'department-001',
  ownerId: 'manager-001',
  projectMembers: [
    { userId: 'developer-001' },
    { userId: 'developer-002' },
  ],
};

const createUser = (
  overrides: Partial<ProjectAccessUser>,
): ProjectAccessUser => ({
  id: 'user-001',
  role: UserRole.DEVELOPER,
  departmentId: null,
  ...overrides,
});

test('SUPER_ADMIN can view any project', () => {
  const user = createUser({ role: UserRole.SUPER_ADMIN });

  assert.equal(canViewProject(user, project), true);
});

test('ADMIN can view any project', () => {
  const user = createUser({ role: UserRole.ADMIN });

  assert.equal(canViewProject(user, project), true);
});

test('CENTRAL RESOURCE_MANAGER can view projects across departments', () => {
  const user = createUser({
    role: UserRole.RESOURCE_MANAGER,
    managerScope: ManagerScope.CENTRAL,
  });

  assert.equal(canViewProject(user, project), true);
});

test('DEPARTMENTAL RESOURCE_MANAGER can view projects in their department', () => {
  const user = createUser({
    role: UserRole.RESOURCE_MANAGER,
    departmentId: 'department-001',
    managerScope: ManagerScope.DEPARTMENTAL,
  });

  assert.equal(canViewProject(user, project), true);
});

test('DEPARTMENTAL RESOURCE_MANAGER cannot view projects in another department', () => {
  const user = createUser({
    role: UserRole.RESOURCE_MANAGER,
    departmentId: 'department-002',
    managerScope: ManagerScope.DEPARTMENTAL,
  });

  assert.equal(canViewProject(user, project), false);
});

test('DEPARTMENTAL RESOURCE_MANAGER without a department is denied', () => {
  const user = createUser({
    role: UserRole.RESOURCE_MANAGER,
    departmentId: null,
    managerScope: ManagerScope.DEPARTMENTAL,
  });

  assert.equal(canViewProject(user, project), false);
});

test('DEVELOPER can view a project they are assigned to', () => {
  const user = createUser({
    id: 'developer-001',
    role: UserRole.DEVELOPER,
  });

  assert.equal(canViewProject(user, project), true);
});

test('DEVELOPER cannot view a project they are not assigned to', () => {
  const user = createUser({
    id: 'developer-003',
    role: UserRole.DEVELOPER,
  });

  assert.equal(canViewProject(user, project), false);
});

test('MINI_ADMIN is denied without delegated access', () => {
  const user = createUser({ role: UserRole.MINI_ADMIN });

  assert.equal(canViewProject(user, project), false);
});

test('STAKEHOLDER is denied without explicit project authorisation', () => {
  const user = createUser({ role: UserRole.STAKEHOLDER });

  assert.equal(canViewProject(user, project), false);
});

test('MINI_ADMIN can view a project with VIEW_PROJECT permission', () => {
  const user = createUser({
    role: UserRole.MINI_ADMIN,
    delegatedPermissions: [ProjectPermission.VIEW_PROJECT],
  });

  assert.equal(canViewProject(user, project), true);
});

test('MINI_ADMIN cannot view a project with only MANAGE_TASKS permission', () => {
  const user = createUser({
    role: UserRole.MINI_ADMIN,
    delegatedPermissions: [ProjectPermission.MANAGE_TASKS],
  });

  assert.equal(canViewProject(user, project), false);
});

test('STAKEHOLDER can view a project with VIEW_PROJECT permission', () => {
  const user = createUser({
    role: UserRole.STAKEHOLDER,
    delegatedPermissions: [ProjectPermission.VIEW_PROJECT],
  });

  assert.equal(canViewProject(user, project), true);
});

test('STAKEHOLDER cannot view a project without VIEW_PROJECT permission', () => {
  const user = createUser({
    role: UserRole.STAKEHOLDER,
    delegatedPermissions: [],
  });

  assert.equal(canViewProject(user, project), false);
});
