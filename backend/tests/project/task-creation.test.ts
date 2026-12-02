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

import Task from '../../src/modules/tasks/models/task.model.js';

import ActivityLog from '../../src/modules/audit/models/activity-log.model.js';

import { createTask } from '../../src/modules/tasks/services/task.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let adminId: mongoose.Types.ObjectId;
let resourceManagerId: mongoose.Types.ObjectId;
let miniAdminId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let stakeholderId: mongoose.Types.ObjectId;
let projectId: mongoose.Types.ObjectId;
let otherProjectId: mongoose.Types.ObjectId;

const createUser = async (
  role: UserRole,
  employeeId: string,
  accountStatus = AccountStatus.ACTIVE,
  employmentStatus = EmploymentStatus.ACTIVE,
) => {
  return User.create({
    firstName: 'Task',
    lastName: 'Test',
    email: `${employeeId.toLowerCase()}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId,
    role,
    designation: 'Test Employee',
    accountStatus,
    employmentStatus,
  });
};

const createProject = async (
  ownerId: mongoose.Types.ObjectId,
  code: string,
  status = ProjectStatus.PLANNING,
) => {
  return Project.create({
    name: `Task Test Project ${code}`,
    code,
    description: 'Task creation integration test.',
    departmentId: new mongoose.Types.ObjectId(),
    ownerId,
    createdBy: adminId,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
    status,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: [],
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

  const admin = await createUser(UserRole.SUPER_ADMIN, 'TASK-ADMIN');
  adminId = admin._id;

  const resourceManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'TASK-RM',
  );
  resourceManagerId = resourceManager._id;

  const miniAdmin = await createUser(
    UserRole.MINI_ADMIN,
    'TASK-MINI',
  );
  miniAdminId = miniAdmin._id;

  const developer = await createUser(
    UserRole.DEVELOPER,
    'TASK-DEV',
  );
  developerId = developer._id;

  const stakeholder = await createUser(
    UserRole.STAKEHOLDER,
    'TASK-STAKEHOLDER',
  );
  stakeholderId = stakeholder._id;

  const project = await createProject(
    resourceManagerId,
    'TASK-CREATE',
  );
  projectId = project._id;

  const otherProject = await createProject(
    resourceManagerId,
    'TASK-OTHER',
  );
  otherProjectId = otherProject._id;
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

test('SUPER_ADMIN can create a task', async () => {
  const task = await createTask(
    {
      projectId: projectId.toString(),
      title: 'Super Admin Task',
    },
    adminId.toString(),
  );

  assert.equal(task.title, 'Super Admin Task');
  assert.equal(task.status, 'TODO');
});

test('ADMIN can create a task', async () => {
  const admin = await createUser(UserRole.ADMIN, 'TASK-ADMIN-2');

  const task = await createTask(
    {
      projectId: projectId.toString(),
      title: 'Admin Created Task',
    },
    admin._id.toString(),
  );

  assert.equal(task.createdBy.toString(), admin._id.toString());
});

test('RESOURCE_MANAGER can create tasks for a project they own', async () => {
  const task = await createTask(
    {
      projectId: projectId.toString(),
      title: 'Resource Manager Task',
    },
    resourceManagerId.toString(),
  );

  assert.equal(task.createdBy.toString(), resourceManagerId.toString());
});

test('RESOURCE_MANAGER cannot create tasks for a project they do not own', async () => {
  const anotherManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'TASK-RM-OTHER',
  );

  await assert.rejects(
    createTask(
      {
        projectId: projectId.toString(),
        title: 'Unauthorized Resource Manager Task',
      },
      anotherManager._id.toString(),
    ),
    /only create tasks for projects they own/i,
  );
});

test('MINI_ADMIN cannot create a task without both required permissions', async () => {
  await ProjectPermissionModel.create({
    projectId,
    userId: miniAdminId,
    permission: ProjectPermission.VIEW_PROJECT,
    grantedBy: adminId,
  });

  await assert.rejects(
    createTask(
      {
        projectId: projectId.toString(),
        title: 'Mini Admin Without Manage Permission',
      },
      miniAdminId.toString(),
    ),
    /VIEW_PROJECT and MANAGE_TASKS/i,
  );
});

test('MINI_ADMIN can create a task with both active permissions', async () => {
  await ProjectPermissionModel.create({
    projectId,
    userId: miniAdminId,
    permission: ProjectPermission.MANAGE_TASKS,
    grantedBy: adminId,
  });

  const task = await createTask(
    {
      projectId: projectId.toString(),
      title: 'Mini Admin Authorized Task',
    },
    miniAdminId.toString(),
  );

  assert.equal(task.createdBy.toString(), miniAdminId.toString());
});

test('MINI_ADMIN cannot create tasks when VIEW_PROJECT permission is revoked', async () => {
  await ProjectPermissionModel.updateOne(
    {
      projectId,
      userId: miniAdminId,
      permission: ProjectPermission.VIEW_PROJECT,
    },
    {
      $set: {
        revokedAt: new Date(),
        revokedBy: adminId,
        revocationReason: 'Test revocation',
      },
    },
  );

  await assert.rejects(
    createTask(
      {
        projectId: projectId.toString(),
        title: 'Mini Admin Without View Permission',
      },
      miniAdminId.toString(),
    ),
    /VIEW_PROJECT and MANAGE_TASKS/i,
  );
});

test('DEVELOPER cannot create tasks', async () => {
  await assert.rejects(
    createTask(
      {
        projectId: projectId.toString(),
        title: 'Developer Created Task',
      },
      developerId.toString(),
    ),
    /not authorized to create tasks/i,
  );
});

test('STAKEHOLDER cannot create tasks', async () => {
  await assert.rejects(
    createTask(
      {
        projectId: projectId.toString(),
        title: 'Stakeholder Created Task',
      },
      stakeholderId.toString(),
    ),
    /not authorized to create tasks/i,
  );
});

test('inactive user account cannot create tasks', async () => {
  const inactiveUser = await createUser(
    UserRole.ADMIN,
    'TASK-INACTIVE',
    AccountStatus.SUSPENDED,
  );

  await assert.rejects(
    createTask(
      {
        projectId: projectId.toString(),
        title: 'Inactive User Task',
      },
      inactiveUser._id.toString(),
    ),
    /active accounts and employment/i,
  );
});

test('inactive employment cannot create tasks', async () => {
  const inactiveEmployee = await createUser(
    UserRole.ADMIN,
    'TASK-EMPLOYMENT-INACTIVE',
    AccountStatus.ACTIVE,
    EmploymentStatus.INACTIVE,
  );

  await assert.rejects(
    createTask(
      {
        projectId: projectId.toString(),
        title: 'Inactive Employment Task',
      },
      inactiveEmployee._id.toString(),
    ),
    /active accounts and employment/i,
  );
});

test('cannot create tasks in ON_HOLD projects', async () => {
  const project = await createProject(
    resourceManagerId,
    'TASK-ON-HOLD',
    ProjectStatus.ON_HOLD,
  );

  await assert.rejects(
    createTask(
      {
        projectId: project._id.toString(),
        title: 'Task In On Hold Project',
      },
      adminId.toString(),
    ),
    /PLANNING or ACTIVE projects/i,
  );
});

test('cannot create tasks in COMPLETED projects', async () => {
  const project = await createProject(
    resourceManagerId,
    'TASK-COMPLETED',
    ProjectStatus.COMPLETED,
  );

  await assert.rejects(
    createTask(
      {
        projectId: project._id.toString(),
        title: 'Task In Completed Project',
      },
      adminId.toString(),
    ),
    /PLANNING or ACTIVE projects/i,
  );
});

test('cannot create tasks in CANCELLED projects', async () => {
  const project = await createProject(
    resourceManagerId,
    'TASK-CANCELLED',
    ProjectStatus.CANCELLED,
  );

  await assert.rejects(
    createTask(
      {
        projectId: project._id.toString(),
        title: 'Task In Cancelled Project',
      },
      adminId.toString(),
    ),
    /PLANNING or ACTIVE projects/i,
  );
});

test('accepts a parent task from the same project', async () => {
  const parent = await createTask(
    {
      projectId: projectId.toString(),
      title: 'Parent Task',
    },
    adminId.toString(),
  );

  const child = await createTask(
    {
      projectId: projectId.toString(),
      parentTaskId: parent._id.toString(),
      title: 'Child Task',
    },
    adminId.toString(),
  );

  assert.equal(child.parentTaskId?.toString(), parent._id.toString());
});

test('rejects a parent task from another project', async () => {
  const parent = await createTask(
    {
      projectId: otherProjectId.toString(),
      title: 'Parent In Another Project',
    },
    adminId.toString(),
  );

  await assert.rejects(
    createTask(
      {
        projectId: projectId.toString(),
        parentTaskId: parent._id.toString(),
        title: 'Invalid Child Task',
      },
      adminId.toString(),
    ),
    /Parent task does not exist in the selected project/i,
  );
});

test('new tasks use default values and have no automatic developer assignment', async () => {
  const task = await createTask(
    {
      projectId: projectId.toString(),
      title: 'Task Defaults Test',
    },
    adminId.toString(),
  );

  assert.equal(task.status, 'TODO');
  assert.equal(task.priority, 'MEDIUM');
  assert.equal(task.description, '');
  assert.equal(task.estimatedHours, null);
  assert.equal(task.dueDate, null);

  const assignments = await mongoose.connection
    .collection('taskassignments')
    .find({ taskId: task._id })
    .toArray();

  assert.equal(assignments.length, 0);
});

test('task creation rolls back when audit logging fails', async () => {
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error('Forced audit-log failure for task creation test.');
    }) as typeof ActivityLog.create;

    await assert.rejects(
      createTask(
        {
          projectId: projectId.toString(),
          title: 'Task Must Roll Back',
        },
        adminId.toString(),
      ),
      /Forced audit-log failure for task creation test/i,
    );
  } finally {
    ActivityLog.create = originalCreate;
  }

  const task = await Task.findOne({
    projectId,
    title: 'Task Must Roll Back',
  });

  assert.equal(task, null);
});
