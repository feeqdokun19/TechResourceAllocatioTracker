
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  ManagerScope,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import Project, {
  ProjectPriority,
  ProjectStatus,
} from '../../src/modules/projects/models/project.model.js';

import ProjectPermissionModel, {
  ProjectPermission,
} from '../../src/modules/projects/models/project-permission.model.js';

import {
  canUserViewProject,
} from '../../src/modules/projects/services/project-access.service.js';

import {
  getProjectForUser,
  getProjectsForUser,
} from '../../src/modules/projects/services/project.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let departmentA: mongoose.Types.ObjectId;
let departmentB: mongoose.Types.ObjectId;
let projectA: mongoose.Types.ObjectId;
let projectB: mongoose.Types.ObjectId;
let superAdminId: mongoose.Types.ObjectId;

const createUser = async (
  role: UserRole,
  suffix: string,
  options: {
    departmentId?: mongoose.Types.ObjectId | null;
    managerScope?: ManagerScope;
    accountStatus?: AccountStatus;
    employmentStatus?: EmploymentStatus;
  } = {},
) => {
  return User.create({
    firstName: 'Access',
    lastName: 'Test',
    email: `access-${suffix}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `ACCESS-${suffix}`,
    role,
    designation: 'Test Position',
    departmentId: options.departmentId ?? null,
    managerScope: options.managerScope,
    accountStatus: options.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus:
      options.employmentStatus ?? EmploymentStatus.ACTIVE,
  });
};

const createProject = async (
  code: string,
  departmentId: mongoose.Types.ObjectId,
  ownerId: mongoose.Types.ObjectId,
  projectMembers: mongoose.Types.ObjectId[] = [],
) => {
  const project = await Project.create({
    name: `Access Test ${code}`,
    code,
    description: 'Project access service integration test.',
    departmentId,
    ownerId,
    createdBy: ownerId,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
    status: ProjectStatus.ACTIVE,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: projectMembers.map((userId) => ({
      userId,
      addedBy: ownerId,
      addedAt: new Date(),
    })),
  });

  return project._id;
};

const grantViewPermission = async (
  projectId: mongoose.Types.ObjectId,
  userId: mongoose.Types.ObjectId,
  grantedBy: mongoose.Types.ObjectId,
) => {
  await ProjectPermissionModel.create({
    projectId,
    userId,
    permission: ProjectPermission.VIEW_PROJECT,
    grantedBy,
    grantedAt: new Date(),
    revokedAt: null,
  });
};

before(async () => {
  assert.ok(
    mongoUri,
    'TRAT_TEST_MONGODB_URI must be configured.',
  );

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

  departmentA = new mongoose.Types.ObjectId();
  departmentB = new mongoose.Types.ObjectId();

  const superAdmin = await createUser(
    UserRole.SUPER_ADMIN,
    'super-admin',
  );

  superAdminId = superAdmin._id;

  const developer = await createUser(
    UserRole.DEVELOPER,
    'developer',
  );

  projectA = await createProject(
    'ACCESS-PROJECT-A',
    departmentA,
    superAdminId,
    [developer._id],
  );

  projectB = await createProject(
    'ACCESS-PROJECT-B',
    departmentB,
    superAdminId,
  );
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

test('SUPER_ADMIN can view any project', async () => {
  assert.equal(
    await canUserViewProject(
      superAdminId.toString(),
      projectB.toString(),
    ),
    true,
  );
});

test('ADMIN can view any project', async () => {
  const admin = await createUser(UserRole.ADMIN, 'admin');

  assert.equal(
    await canUserViewProject(
      admin._id.toString(),
      projectB.toString(),
    ),
    true,
  );
});

test('CENTRAL RESOURCE_MANAGER can view projects across departments', async () => {
  const manager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'central-manager',
    { managerScope: ManagerScope.CENTRAL },
  );

  assert.equal(
    await canUserViewProject(
      manager._id.toString(),
      projectB.toString(),
    ),
    true,
  );
});

test('DEPARTMENTAL RESOURCE_MANAGER can view projects in their department', async () => {
  const manager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'department-manager',
    {
      departmentId: departmentA,
      managerScope: ManagerScope.DEPARTMENTAL,
    },
  );

  assert.equal(
    await canUserViewProject(
      manager._id.toString(),
      projectA.toString(),
    ),
    true,
  );

  assert.equal(
    await canUserViewProject(
      manager._id.toString(),
      projectB.toString(),
    ),
    false,
  );
});

test('DEPARTMENTAL RESOURCE_MANAGER without a department cannot view projects', async () => {
  const manager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'manager-no-department',
    { managerScope: ManagerScope.DEPARTMENTAL },
  );

  assert.equal(
    await canUserViewProject(
      manager._id.toString(),
      projectA.toString(),
    ),
    false,
  );
});

test('DEVELOPER can view a project they belong to', async () => {
  const developer = await User.findOne({
    email: 'access-developer@example.test',
  });

  assert.ok(developer);

  assert.equal(
    await canUserViewProject(
      developer._id.toString(),
      projectA.toString(),
    ),
    true,
  );

  assert.equal(
    await canUserViewProject(
      developer._id.toString(),
      projectB.toString(),
    ),
    false,
  );
});

test('MINI_ADMIN with active VIEW_PROJECT permission can view project', async () => {
  const miniAdmin = await createUser(
    UserRole.MINI_ADMIN,
    'mini-admin',
  );

  await grantViewPermission(
    projectA,
    miniAdmin._id,
    superAdminId,
  );

  assert.equal(
    await canUserViewProject(
      miniAdmin._id.toString(),
      projectA.toString(),
    ),
    true,
  );
});

test('STAKEHOLDER with active VIEW_PROJECT permission can view project', async () => {
  const stakeholder = await createUser(
    UserRole.STAKEHOLDER,
    'stakeholder',
  );

  await grantViewPermission(
    projectA,
    stakeholder._id,
    superAdminId,
  );

  assert.equal(
    await canUserViewProject(
      stakeholder._id.toString(),
      projectA.toString(),
    ),
    true,
  );
});

test('MINI_ADMIN without active VIEW_PROJECT permission cannot view project', async () => {
  const miniAdmin = await createUser(
    UserRole.MINI_ADMIN,
    'mini-admin-no-view',
  );

  assert.equal(
    await canUserViewProject(
      miniAdmin._id.toString(),
      projectA.toString(),
    ),
    false,
  );
});

test('MANAGE_TASKS permission alone does not grant project visibility', async () => {
  const miniAdmin = await createUser(
    UserRole.MINI_ADMIN,
    'mini-admin-task-only',
  );

  await ProjectPermissionModel.create({
    projectId: projectA,
    userId: miniAdmin._id,
    permission: ProjectPermission.MANAGE_TASKS,
    grantedBy: superAdminId,
    grantedAt: new Date(),
    revokedAt: null,
  });

  assert.equal(
    await canUserViewProject(
      miniAdmin._id.toString(),
      projectA.toString(),
    ),
    false,
  );
});

test('revoked VIEW_PROJECT permission does not grant access', async () => {
  const stakeholder = await createUser(
    UserRole.STAKEHOLDER,
    'revoked-stakeholder',
  );

  await ProjectPermissionModel.create({
    projectId: projectA,
    userId: stakeholder._id,
    permission: ProjectPermission.VIEW_PROJECT,
    grantedBy: superAdminId,
    grantedAt: new Date(),
    revokedAt: new Date(),
    revokedBy: superAdminId,
    revocationReason: 'Access revoked for testing.',
  });

  assert.equal(
    await canUserViewProject(
      stakeholder._id.toString(),
      projectA.toString(),
    ),
    false,
  );
});

test('inactive account cannot view a project', async () => {
  const user = await createUser(
    UserRole.ADMIN,
    'suspended-admin',
    { accountStatus: AccountStatus.SUSPENDED },
  );

  await assert.rejects(
    canUserViewProject(
      user._id.toString(),
      projectA.toString(),
    ),
    /account or employment is not active/,
  );
});

test('terminated employee cannot view a project', async () => {
  const user = await createUser(
    UserRole.ADMIN,
    'terminated-admin',
    { employmentStatus: EmploymentStatus.TERMINATED },
  );

  await assert.rejects(
    canUserViewProject(
      user._id.toString(),
      projectA.toString(),
    ),
    /account or employment is not active/,
  );
});

test('invalid user ID is rejected', async () => {
  await assert.rejects(
    canUserViewProject(
      'invalid-user-id',
      projectA.toString(),
    ),
    /Invalid user ID/,
  );
});

test('invalid project ID is rejected', async () => {
  await assert.rejects(
    canUserViewProject(
      superAdminId.toString(),
      'invalid-project-id',
    ),
    /Invalid project ID/,
  );
});

test('missing project is rejected', async () => {
  await assert.rejects(
    canUserViewProject(
      superAdminId.toString(),
      new mongoose.Types.ObjectId().toString(),
    ),
    /Project not found/,
  );
});

test('missing user is rejected', async () => {
  await assert.rejects(
    canUserViewProject(
      new mongoose.Types.ObjectId().toString(),
      projectA.toString(),
    ),
    /User not found/,
  );
});


test('authorised user retrieves project details with populated user references', async () => {
  const project = await getProjectForUser(
    projectA.toString(),
    superAdminId.toString(),
  );

  assert.equal(project.name, 'Access Test ACCESS-PROJECT-A');
  assert.equal(project.code, 'ACCESS-PROJECT-A');

  assert.equal(typeof project.ownerId, 'object');
  assert.equal(project.ownerId.firstName, 'Access');
  assert.equal(project.ownerId.email, 'access-super-admin@example.test');

  assert.equal(typeof project.createdBy, 'object');
  assert.equal(project.createdBy.email, 'access-super-admin@example.test');

  assert.equal(project.projectMembers.length, 1);
  assert.equal(typeof project.projectMembers[0].userId, 'object');
  assert.equal(project.projectMembers[0].userId.role, UserRole.DEVELOPER);
  assert.equal(typeof project.projectMembers[0].addedBy, 'object');
});

test('user without project visibility cannot retrieve project details', async () => {
  const developer = await createUser(
    UserRole.DEVELOPER,
    'unauthorised-details-viewer',
  );

  await assert.rejects(
    getProjectForUser(
      projectB.toString(),
      developer._id.toString(),
    ),
    /Project not found/,
  );
});

test('project details retrieval rejects invalid project ID', async () => {
  await assert.rejects(
    getProjectForUser(
      'invalid-project-id',
      superAdminId.toString(),
    ),
    /Invalid project ID/,
  );
});

test('project details retrieval rejects invalid user ID', async () => {
  await assert.rejects(
    getProjectForUser(
      projectA.toString(),
      'invalid-user-id',
    ),
    /Invalid user ID/,
  );
});

test('inactive user cannot retrieve project details', async () => {
  const suspendedAdmin = await createUser(
    UserRole.ADMIN,
    'suspended-details-viewer',
    { accountStatus: AccountStatus.SUSPENDED },
  );

  await assert.rejects(
    getProjectForUser(
      projectA.toString(),
      suspendedAdmin._id.toString(),
    ),
    /account or employment is not active/,
  );
});
