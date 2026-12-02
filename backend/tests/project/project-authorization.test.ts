
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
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
  addProjectMember,
  removeProjectMember,
  updateProject,
} from '../../src/modules/projects/services/project.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let superAdminId: mongoose.Types.ObjectId;
let miniAdminId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let projectId: mongoose.Types.ObjectId;

const createUser = async (
  role: UserRole,
  suffix: string,
) => {
  return User.create({
    firstName: 'Authorization',
    lastName: 'Test',
    email: `authorization-${suffix}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `AUTH-${suffix}`,
    role,
    designation: 'Test Position',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });
};

const grantPermission = async (
  permission: ProjectPermission,
) => {
  await ProjectPermissionModel.create({
    projectId,
    userId: miniAdminId,
    permission,
    grantedBy: superAdminId,
    grantedAt: new Date(),
    revokedAt: null,
  });
};

const resetProject = async () => {
  await ProjectPermissionModel.deleteMany({ projectId });

  const project = await Project.findById(projectId);

  assert.ok(project);

  project.name = 'Authorization Test Project';
  project.description = 'Original description';
  project.projectMembers = [];

  await project.save();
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

  const superAdmin = await createUser(
    UserRole.SUPER_ADMIN,
    'super-admin',
  );

  const miniAdmin = await createUser(
    UserRole.MINI_ADMIN,
    'mini-admin',
  );

  const developer = await createUser(
    UserRole.DEVELOPER,
    'developer',
  );

  const project = await Project.create({
    name: 'Authorization Test Project',
    code: 'AUTH-PROJECT',
    description: 'Project authorization integration test.',
    departmentId: new mongoose.Types.ObjectId(),
    ownerId: superAdmin._id,
    createdBy: superAdmin._id,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
    status: ProjectStatus.ACTIVE,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: [],
  });

  superAdminId = superAdmin._id;
  miniAdminId = miniAdmin._id;
  developerId = developer._id;
  projectId = project._id;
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

test('MINI_ADMIN cannot update project with UPDATE_PROJECT_DETAILS alone', async () => {
  await resetProject();

  await grantPermission(
    ProjectPermission.UPDATE_PROJECT_DETAILS,
  );

  await assert.rejects(
    updateProject(
      projectId.toString(),
      { description: 'Unauthorized update' },
      miniAdminId.toString(),
      UserRole.MINI_ADMIN,
    ),
    /VIEW_PROJECT/,
  );

  const project = await Project.findById(projectId);

  assert.ok(project);
  assert.equal(project.description, 'Original description');
});

test('MINI_ADMIN can update project with VIEW_PROJECT and UPDATE_PROJECT_DETAILS', async () => {
  await resetProject();

  await grantPermission(ProjectPermission.VIEW_PROJECT);
  await grantPermission(
    ProjectPermission.UPDATE_PROJECT_DETAILS,
  );

  const updatedProject = await updateProject(
    projectId.toString(),
    { description: 'Authorized update' },
    miniAdminId.toString(),
    UserRole.MINI_ADMIN,
  );

  assert.equal(
    updatedProject.description,
    'Authorized update',
  );
});

test('MINI_ADMIN cannot add a member with MANAGE_PROJECT_MEMBERS alone', async () => {
  await resetProject();

  await grantPermission(
    ProjectPermission.MANAGE_PROJECT_MEMBERS,
  );

  await assert.rejects(
    addProjectMember(
      projectId.toString(),
      { userId: developerId.toString() },
      miniAdminId.toString(),
      UserRole.MINI_ADMIN,
    ),
    /VIEW_PROJECT/,
  );

  const project = await Project.findById(projectId);

  assert.ok(project);
  assert.equal(project.projectMembers.length, 0);
});

test('MINI_ADMIN can add a member with VIEW_PROJECT and MANAGE_PROJECT_MEMBERS', async () => {
  await resetProject();

  await grantPermission(ProjectPermission.VIEW_PROJECT);
  await grantPermission(
    ProjectPermission.MANAGE_PROJECT_MEMBERS,
  );

  const updatedProject = await addProjectMember(
    projectId.toString(),
    { userId: developerId.toString() },
    miniAdminId.toString(),
    UserRole.MINI_ADMIN,
  );

  assert.equal(updatedProject.projectMembers.length, 1);

  assert.equal(
    updatedProject.projectMembers[0]?.userId.toString(),
    developerId.toString(),
  );
});

test('MINI_ADMIN cannot remove a member with MANAGE_PROJECT_MEMBERS alone', async () => {
  await resetProject();

  const project = await Project.findById(projectId);

  assert.ok(project);

  project.projectMembers.push({
    userId: developerId,
    addedBy: superAdminId,
    addedAt: new Date(),
  });

  await project.save();

  await grantPermission(
    ProjectPermission.MANAGE_PROJECT_MEMBERS,
  );

  await assert.rejects(
    removeProjectMember(
      projectId.toString(),
      developerId.toString(),
      miniAdminId.toString(),
      UserRole.MINI_ADMIN,
    ),
    /VIEW_PROJECT/,
  );

  const projectAfterAttempt = await Project.findById(projectId);

  assert.ok(projectAfterAttempt);
  assert.equal(projectAfterAttempt.projectMembers.length, 1);
});

test('MINI_ADMIN can remove a member with VIEW_PROJECT and MANAGE_PROJECT_MEMBERS', async () => {
  await resetProject();

  const project = await Project.findById(projectId);

  assert.ok(project);

  project.projectMembers.push({
    userId: developerId,
    addedBy: superAdminId,
    addedAt: new Date(),
  });

  await project.save();

  await grantPermission(ProjectPermission.VIEW_PROJECT);
  await grantPermission(
    ProjectPermission.MANAGE_PROJECT_MEMBERS,
  );

  const updatedProject = await removeProjectMember(
    projectId.toString(),
    developerId.toString(),
    miniAdminId.toString(),
    UserRole.MINI_ADMIN,
  );

  assert.equal(updatedProject.projectMembers.length, 0);
});
