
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

import Task, {
  TaskStatus,
} from '../../src/modules/tasks/models/task.model.js';

import TaskAssignment, {
  TaskAssignmentStatus,
} from '../../src/modules/tasks/models/task-assignment.model.js';

import ActivityLog from '../../src/modules/audit/models/activity-log.model.js';

import {
  assignDeveloperToTask,
  unassignDeveloperFromTask,
} from '../../src/modules/tasks/services/task.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let superAdminId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let resourceManagerId: mongoose.Types.ObjectId;
let miniAdminId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let projectId: mongoose.Types.ObjectId;

const createUser = async (
  role: UserRole,
  employeeId: string,
  accountStatus = AccountStatus.ACTIVE,
  employmentStatus = EmploymentStatus.ACTIVE,
) => {
  return User.create({
    firstName: 'Assignment',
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
    name: `Assignment Test Project ${code}`,
    code,
    description: 'Task assignment integration test.',
    departmentId: new mongoose.Types.ObjectId(),
    ownerId,
    createdBy: superAdminId,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
    status,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: [],
  });
};

const createTask = async (
  targetProjectId = projectId,
  status = TaskStatus.TODO,
) => {
  return Task.create({
    projectId: targetProjectId,
    title: `Assignment Test Task ${new mongoose.Types.ObjectId().toString().slice(-6)}`,
    createdBy: superAdminId,
    status,
  });
};

const addProjectMember = async (
  targetProjectId: mongoose.Types.ObjectId,
  targetDeveloperId: mongoose.Types.ObjectId,
) => {
  await Project.updateOne(
    { _id: targetProjectId },
    {
      $push: {
        projectMembers: {
          userId: targetDeveloperId,
          addedBy: superAdminId,
          addedAt: new Date(),
        },
      },
    },
  );
};

const assign = (
  taskId: mongoose.Types.ObjectId,
  actorId = adminId,
  targetDeveloperId = developerId,
) => {
  return assignDeveloperToTask(
    {
      taskId: taskId.toString(),
      developerId: targetDeveloperId.toString(),
    },
    actorId.toString(),
  );
};

const unassign = (
  assignmentId: mongoose.Types.ObjectId,
  actorId = adminId,
  reason = 'Project resource reassignment.',
) => {
  return unassignDeveloperFromTask(
    {
      assignmentId: assignmentId.toString(),
      reason,
    },
    actorId.toString(),
  );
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

  const superAdmin = await createUser(
    UserRole.SUPER_ADMIN,
    'ASSIGN-SUPER',
  );
  superAdminId = superAdmin._id;

  const admin = await createUser(
    UserRole.ADMIN,
    'ASSIGN-ADMIN',
  );
  adminId = admin._id;

  const resourceManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'ASSIGN-RM',
  );
  resourceManagerId = resourceManager._id;

  const miniAdmin = await createUser(
    UserRole.MINI_ADMIN,
    'ASSIGN-MINI',
  );
  miniAdminId = miniAdmin._id;

  const developer = await createUser(
    UserRole.DEVELOPER,
    'ASSIGN-DEV',
  );
  developerId = developer._id;

  const project = await createProject(
    resourceManagerId,
    'ASSIGN-SERVICE',
  );
  projectId = project._id;

  await addProjectMember(projectId, developerId);

  await TaskAssignment.init();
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

test('SUPER_ADMIN can assign an active project developer', async () => {
  const task = await createTask();

  const assignment = await assign(task._id, superAdminId);

  assert.equal(assignment.taskId.toString(), task._id.toString());
  assert.equal(assignment.userId.toString(), developerId.toString());
  assert.equal(assignment.assignedBy.toString(), superAdminId.toString());
  assert.equal(assignment.status, TaskAssignmentStatus.ASSIGNED);
});

test('ADMIN can assign an active project developer', async () => {
  const task = await createTask();

  const assignment = await assign(task._id);

  assert.equal(assignment.assignedBy.toString(), adminId.toString());
});

test('RESOURCE_MANAGER can assign developers to a project they own', async () => {
  const task = await createTask();

  const assignment = await assign(task._id, resourceManagerId);

  assert.equal(
    assignment.assignedBy.toString(),
    resourceManagerId.toString(),
  );
});

test('RESOURCE_MANAGER cannot assign developers to a project they do not own', async () => {
  const anotherManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'ASSIGN-RM-OTHER',
  );

  const task = await createTask();

  await assert.rejects(
    assign(task._id, anotherManager._id),
    /only assign developers to projects they own/i,
  );
});

test('MINI_ADMIN cannot assign without both VIEW_PROJECT and MANAGE_TASKS', async () => {
  const task = await createTask();

  await ProjectPermissionModel.create({
    projectId,
    userId: miniAdminId,
    permission: ProjectPermission.VIEW_PROJECT,
    grantedBy: superAdminId,
  });

  await assert.rejects(
    assign(task._id, miniAdminId),
    /VIEW_PROJECT and MANAGE_TASKS/i,
  );
});

test('MINI_ADMIN can assign with both active permissions', async () => {
  const task = await createTask();

  await ProjectPermissionModel.create({
    projectId,
    userId: miniAdminId,
    permission: ProjectPermission.MANAGE_TASKS,
    grantedBy: superAdminId,
  });

  const assignment = await assign(task._id, miniAdminId);

  assert.equal(
    assignment.assignedBy.toString(),
    miniAdminId.toString(),
  );
});

test('DEVELOPER cannot assign developers to tasks', async () => {
  const task = await createTask();

  await assert.rejects(
    assign(task._id, developerId),
    /not authorized to assign developers/i,
  );
});

test('cannot assign to a task outside TODO status', async () => {
  const task = await createTask(projectId, TaskStatus.IN_PROGRESS);

  await assert.rejects(
    assign(task._id),
    /TODO status/i,
  );
});

test('can assign developers in a PLANNING project', async () => {
  const task = await createTask();

  const assignment = await assign(task._id);

  assert.equal(assignment.status, TaskAssignmentStatus.ASSIGNED);
});

test('can assign developers in an ACTIVE project', async () => {
  const activeProject = await createProject(
    resourceManagerId,
    'ASSIGN-ACTIVE',
    ProjectStatus.ACTIVE,
  );

  await addProjectMember(activeProject._id, developerId);

  const task = await createTask(activeProject._id);

  const assignment = await assign(task._id);

  assert.ok(assignment._id);
});

test('cannot assign developers in an ON_HOLD project', async () => {
  const targetProject = await createProject(
    resourceManagerId,
    'ASSIGN-HOLD',
    ProjectStatus.ON_HOLD,
  );

  await addProjectMember(targetProject._id, developerId);

  const task = await createTask(targetProject._id);

  await assert.rejects(
    assign(task._id),
    /PLANNING or ACTIVE projects/i,
  );
});

test('cannot assign developers in a COMPLETED project', async () => {
  const targetProject = await createProject(
    resourceManagerId,
    'ASSIGN-COMPLETED',
    ProjectStatus.COMPLETED,
  );

  await addProjectMember(targetProject._id, developerId);

  const task = await createTask(targetProject._id);

  await assert.rejects(
    assign(task._id),
    /PLANNING or ACTIVE projects/i,
  );
});

test('cannot assign developers in a CANCELLED project', async () => {
  const targetProject = await createProject(
    resourceManagerId,
    'ASSIGN-CANCELLED',
    ProjectStatus.CANCELLED,
  );

  await addProjectMember(targetProject._id, developerId);

  const task = await createTask(targetProject._id);

  await assert.rejects(
    assign(task._id),
    /PLANNING or ACTIVE projects/i,
  );
});

test('only users with the DEVELOPER role can be assigned', async () => {
  const task = await createTask();

  const stakeholder = await createUser(
    UserRole.STAKEHOLDER,
    'ASSIGN-STAKEHOLDER',
  );

  await assert.rejects(
    assign(task._id, adminId, stakeholder._id),
    /Only users with the DEVELOPER role/i,
  );
});

test('inactive developer accounts cannot be assigned', async () => {
  const task = await createTask();

  const inactiveDeveloper = await createUser(
    UserRole.DEVELOPER,
    'ASSIGN-INACTIVE',
    AccountStatus.SUSPENDED,
  );

  await addProjectMember(projectId, inactiveDeveloper._id);

  await assert.rejects(
    assign(task._id, adminId, inactiveDeveloper._id),
    /active account and active employment/i,
  );
});

test('developers who are not project members cannot be assigned', async () => {
  const task = await createTask();

  const anotherDeveloper = await createUser(
    UserRole.DEVELOPER,
    'ASSIGN-NON-MEMBER',
  );

  await assert.rejects(
    assign(task._id, adminId, anotherDeveloper._id),
    /must be a member of the project/i,
  );
});

test('prevents duplicate active assignments', async () => {
  const task = await createTask();

  await assign(task._id);

  await assert.rejects(
    assign(task._id),
    /already has an active assignment/i,
  );
});

test('assignment does not automatically change project membership', async () => {
  const task = await createTask();

  const anotherDeveloper = await createUser(
    UserRole.DEVELOPER,
    'ASSIGN-NO-AUTO-MEMBER',
  );

  await assert.rejects(
    assign(task._id, adminId, anotherDeveloper._id),
    /must be a member of the project/i,
  );

  const project = await Project.findById(projectId);

  assert.equal(
    project?.projectMembers.some(
      (member) =>
        member.userId.toString() === anotherDeveloper._id.toString(),
    ),
    false,
  );
});

test('assignment rolls back when audit logging fails', async () => {
  const task = await createTask();
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error(
        'Forced audit-log failure for task assignment test.',
      );
    }) as typeof ActivityLog.create;

    await assert.rejects(
      assign(task._id),
      /Forced audit-log failure for task assignment test/i,
    );
  } finally {
    ActivityLog.create = originalCreate;
  }

  const assignment = await TaskAssignment.findOne({
    taskId: task._id,
    userId: developerId,
    unassignedAt: null,
  });

  assert.equal(assignment, null);
});

test('ADMIN can unassign a developer and preserve assignment history', async () => {
  const task = await createTask();
  const assignment = await assign(task._id);

  const result = await unassign(assignment._id);

  assert.ok(result.unassignedAt);
  assert.equal(result.unassignedBy?.toString(), adminId.toString());
  assert.equal(
    result.unassignmentReason,
    'Project resource reassignment.',
  );
  assert.equal(result.status, TaskAssignmentStatus.ASSIGNED);

  const savedAssignment = await TaskAssignment.findById(assignment._id);

  assert.ok(savedAssignment?.unassignedAt);
});

test('SUPER_ADMIN can unassign a developer', async () => {
  const task = await createTask();
  const assignment = await assign(task._id);

  const result = await unassign(
    assignment._id,
    superAdminId,
  );

  assert.equal(
    result.unassignedBy?.toString(),
    superAdminId.toString(),
  );
});

test('RESOURCE_MANAGER can unassign developers from projects they own', async () => {
  const task = await createTask();
  const assignment = await assign(task._id);

  const result = await unassign(
    assignment._id,
    resourceManagerId,
  );

  assert.ok(result.unassignedAt);
});

test('RESOURCE_MANAGER cannot unassign developers from projects they do not own', async () => {
  const anotherManager = await createUser(
    UserRole.RESOURCE_MANAGER,
    'UNASSIGN-RM-OTHER',
  );

  const task = await createTask();
  const assignment = await assign(task._id);

  await assert.rejects(
    unassign(assignment._id, anotherManager._id),
    /only unassign developers from projects they own/i,
  );
});

test('MINI_ADMIN cannot unassign without both required permissions', async () => {
  const targetProject = await createProject(
    resourceManagerId,
    'UNASSIGN-MINI-DENIED',
  );

  await addProjectMember(targetProject._id, developerId);

  const task = await createTask(targetProject._id);
  const assignment = await assign(task._id);

  await ProjectPermissionModel.create({
    projectId: targetProject._id,
    userId: miniAdminId,
    permission: ProjectPermission.VIEW_PROJECT,
    grantedBy: superAdminId,
  });

  await assert.rejects(
    unassign(assignment._id, miniAdminId),
    /VIEW_PROJECT and MANAGE_TASKS/i,
  );
});

test('MINI_ADMIN can unassign with both active permissions', async () => {
  const targetProject = await createProject(
    resourceManagerId,
    'UNASSIGN-MINI',
  );

  await addProjectMember(targetProject._id, developerId);

  const task = await createTask(targetProject._id);
  const assignment = await assign(task._id);

  await ProjectPermissionModel.create([
    {
      projectId: targetProject._id,
      userId: miniAdminId,
      permission: ProjectPermission.VIEW_PROJECT,
      grantedBy: superAdminId,
    },
    {
      projectId: targetProject._id,
      userId: miniAdminId,
      permission: ProjectPermission.MANAGE_TASKS,
      grantedBy: superAdminId,
    },
  ]);

  const result = await unassign(
    assignment._id,
    miniAdminId,
  );

  assert.ok(result.unassignedAt);
});

test('DEVELOPER cannot unassign task assignments', async () => {
  const task = await createTask();
  const assignment = await assign(task._id);

  await assert.rejects(
    unassign(assignment._id, developerId),
    /not authorized to unassign developers/i,
  );
});

test('unassignment is permitted regardless of assignment status', async () => {
  const statuses = Object.values(TaskAssignmentStatus);

  for (const status of statuses) {
    const task = await createTask();
    const assignment = await assign(task._id);

    assignment.status = status;
    await assignment.save();

    const result = await unassign(assignment._id);

    assert.ok(
      result.unassignedAt,
      `Expected unassignment to succeed for status ${status}`,
    );

    assert.equal(result.status, status);
  }
});

test('cannot unassign an assignment more than once', async () => {
  const task = await createTask();
  const assignment = await assign(task._id);

  await unassign(assignment._id);

  await assert.rejects(
    unassign(assignment._id),
    /already been unassigned/i,
  );
});

test('unassignment requires a non-empty reason', async () => {
  const task = await createTask();
  const assignment = await assign(task._id);

  await assert.rejects(
    unassign(
      assignment._id,
      adminId,
      '   ',
    ),
    /reason is required/i,
  );
});

test('unassignment reason cannot exceed 500 characters', async () => {
  const task = await createTask();
  const assignment = await assign(task._id);

  await assert.rejects(
    unassign(
      assignment._id,
      adminId,
      'R'.repeat(501),
    ),
    /reason is required/i,
  );
});

test('allows reassignment after unassignment while preserving previous history', async () => {
  const task = await createTask();
  const firstAssignment = await assign(task._id);

  await unassign(firstAssignment._id);

  const secondAssignment = await assign(task._id);

  assert.notEqual(
    firstAssignment._id.toString(),
    secondAssignment._id.toString(),
  );

  const previousAssignment = await TaskAssignment.findById(
    firstAssignment._id,
  );

  assert.ok(previousAssignment?.unassignedAt);

  assert.equal(
    previousAssignment?.unassignmentReason,
    'Project resource reassignment.',
  );
});

test('unassignment rolls back when audit logging fails', async () => {
  const task = await createTask();
  const assignment = await assign(task._id);
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error(
        'Forced audit-log failure for task unassignment test.',
      );
    }) as typeof ActivityLog.create;

    await assert.rejects(
      unassign(assignment._id),
      /Forced audit-log failure for task unassignment test/i,
    );
  } finally {
    ActivityLog.create = originalCreate;
  }

  const savedAssignment = await TaskAssignment.findById(
    assignment._id,
  );

  assert.equal(savedAssignment?.unassignedAt, null);
  assert.equal(savedAssignment?.unassignedBy, null);
});