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

import Task, {
  TaskStatus,
} from '../../src/modules/tasks/models/task.model.js';

import TaskAssignment, {
  TaskAssignmentStatus,
} from '../../src/modules/tasks/models/task-assignment.model.js';

import TaskAssignmentStatusHistory from '../../src/modules/tasks/models/task-assignment-status-history.model.js';

import TaskAssignmentSubmission, {
  SubmissionReviewStatus,
} from '../../src/modules/tasks/models/task-assignment-submission.model.js';

import TaskStatusHistory from '../../src/modules/tasks/models/task-status-history.model.js';

import ActivityLog from '../../src/modules/audit/models/activity-log.model.js';

import {
  updateTaskAssignmentStatus,
  submitTaskAssignment,
} from '../../src/modules/tasks/services/task.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let superAdminId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let developerAId: mongoose.Types.ObjectId;
let developerBId: mongoose.Types.ObjectId;
let projectId: mongoose.Types.ObjectId;

const createUser = async (
  role: UserRole,
  employeeId: string,
  accountStatus = AccountStatus.ACTIVE,
  employmentStatus = EmploymentStatus.ACTIVE,
) => {
  return User.create({
    firstName: 'Workflow',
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

const createTask = async (
  status = TaskStatus.TODO,
) => {
  return Task.create({
    projectId,
    title: `Workflow Test ${new mongoose.Types.ObjectId().toString().slice(-6)}`,
    createdBy: superAdminId,
    status,
  });
};

const createAssignment = async (
  taskId: mongoose.Types.ObjectId,
  userId: mongoose.Types.ObjectId,
  status = TaskAssignmentStatus.ASSIGNED,
) => {
  return TaskAssignment.create({
    taskId,
    userId,
    assignedBy: adminId,
    status,
  });
};

const updateStatus = (
  assignmentId: mongoose.Types.ObjectId,
  actorId: mongoose.Types.ObjectId,
  status:
    | TaskAssignmentStatus.IN_PROGRESS
    | TaskAssignmentStatus.BLOCKED,
  reason?: string,
) => {
  return updateTaskAssignmentStatus(
    {
      assignmentId: assignmentId.toString(),
      status,
      reason,
    },
    actorId.toString(),
  );
};

const submitAssignment = (
  assignmentId: mongoose.Types.ObjectId,
  actorId: mongoose.Types.ObjectId,
  completionNote = 'Completed the assigned development work.',
  evidenceLinks = ['https://example.com/evidence'],
) => {
  return submitTaskAssignment(
    {
      assignmentId: assignmentId.toString(),
      completionNote,
      evidenceLinks,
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
    'WORKFLOW-SUPER',
  );
  superAdminId = superAdmin._id;

  const admin = await createUser(
    UserRole.ADMIN,
    'WORKFLOW-ADMIN',
  );
  adminId = admin._id;

  const developerA = await createUser(
    UserRole.DEVELOPER,
    'WORKFLOW-DEV-A',
  );
  developerAId = developerA._id;

  const developerB = await createUser(
    UserRole.DEVELOPER,
    'WORKFLOW-DEV-B',
  );
  developerBId = developerB._id;

  const project = await Project.create({
    name: 'Assignment Workflow Test Project',
    code: 'WORKFLOW-TEST',
    description: 'Assignment workflow integration tests.',
    departmentId: new mongoose.Types.ObjectId(),
    ownerId: superAdminId,
    createdBy: superAdminId,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
    status: ProjectStatus.PLANNING,
    priority: ProjectPriority.MEDIUM,
    progress: 0,
    projectMembers: [],
  });

  projectId = project._id;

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

test('Developer can start an assigned task', async () => {
  const task = await createTask();
  const assignment = await createAssignment(task._id, developerAId);

  const updated = await updateStatus(
    assignment._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  assert.equal(updated.status, TaskAssignmentStatus.IN_PROGRESS);

  const updatedTask = await Task.findById(task._id);

  assert.equal(updatedTask?.status, TaskStatus.IN_PROGRESS);

  const history = await TaskAssignmentStatusHistory.find({
    assignmentId: assignment._id,
  });

  assert.equal(history.length, 1);
  assert.equal(history[0].previousStatus, TaskAssignmentStatus.ASSIGNED);
  assert.equal(history[0].newStatus, TaskAssignmentStatus.IN_PROGRESS);

  const taskHistory = await TaskStatusHistory.find({
    taskId: task._id,
  });

  assert.equal(taskHistory.length, 1);
  assert.equal(taskHistory[0].newStatus, TaskStatus.IN_PROGRESS);
});

test('Task becomes BLOCKED only when all active assignments are BLOCKED', async () => {
  const task = await createTask();

  const assignmentA = await createAssignment(task._id, developerAId);
  const assignmentB = await createAssignment(task._id, developerBId);

  await updateStatus(
    assignmentA._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await updateStatus(
    assignmentA._id,
    developerAId,
    TaskAssignmentStatus.BLOCKED,
    'Waiting for required access.',
  );

  let updatedTask = await Task.findById(task._id);

  assert.equal(
    updatedTask?.status,
    TaskStatus.IN_PROGRESS,
    'Task should remain IN_PROGRESS while another developer is not blocked.',
  );

  await updateStatus(
    assignmentB._id,
    developerBId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await updateStatus(
    assignmentB._id,
    developerBId,
    TaskAssignmentStatus.BLOCKED,
    'Waiting for the same dependency.',
  );

  updatedTask = await Task.findById(task._id);

  assert.equal(
    updatedTask?.status,
    TaskStatus.BLOCKED,
    'Task should become BLOCKED when all active assignments are blocked.',
  );

  await updateStatus(
    assignmentA._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
    'Blocker resolved.',
  );

  updatedTask = await Task.findById(task._id);

  assert.equal(
    updatedTask?.status,
    TaskStatus.IN_PROGRESS,
    'Task should return to IN_PROGRESS when a blocked developer resumes.',
  );
});

test('Rejected developer can resume work', async () => {
  const task = await createTask(TaskStatus.IN_PROGRESS);

  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.REJECTED,
  );

  const updated = await updateStatus(
    assignment._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
    'Addressing review feedback.',
  );

  assert.equal(updated.status, TaskAssignmentStatus.IN_PROGRESS);

  const updatedTask = await Task.findById(task._id);

  assert.equal(updatedTask?.status, TaskStatus.IN_PROGRESS);
});

test('Developer cannot update another developer assignment', async () => {
  const task = await createTask();

  const assignment = await createAssignment(task._id, developerAId);

  await assert.rejects(
    updateStatus(
      assignment._id,
      developerBId,
      TaskAssignmentStatus.IN_PROGRESS,
    ),
    /only update their own task assignments/i,
  );

  const unchanged = await TaskAssignment.findById(assignment._id);

  assert.equal(unchanged?.status, TaskAssignmentStatus.ASSIGNED);
});

test('Non-developer cannot update a task assignment', async () => {
  const task = await createTask();

  const assignment = await createAssignment(task._id, developerAId);

  await assert.rejects(
    updateStatus(
      assignment._id,
      adminId,
      TaskAssignmentStatus.IN_PROGRESS,
    ),
    /only active developers can update their own task assignments/i,
  );

  const unchanged = await TaskAssignment.findById(assignment._id);

  assert.equal(unchanged?.status, TaskAssignmentStatus.ASSIGNED);
});

test('Developer cannot make an invalid assignment status transition', async () => {
  const task = await createTask();

  const assignment = await createAssignment(task._id, developerAId);

  await assert.rejects(
    updateStatus(
      assignment._id,
      developerAId,
      TaskAssignmentStatus.BLOCKED,
    ),
    /cannot change assignment status/i,
  );

  const unchanged = await TaskAssignment.findById(assignment._id);

  assert.equal(unchanged?.status, TaskAssignmentStatus.ASSIGNED);
});

test('Assignment status changes are recorded in audit logs', async () => {
  const task = await createTask();

  const assignment = await createAssignment(task._id, developerAId);

  await updateStatus(
    assignment._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  const assignmentLog = await ActivityLog.findOne({
    resourceId: assignment._id,
    action: 'TASK_ASSIGNMENT_STATUS_CHANGED',
  });

  assert.ok(assignmentLog);

  const taskLog = await ActivityLog.findOne({
    resourceId: task._id,
    action: 'TASK_STATUS_CHANGED',
  });

  assert.ok(taskLog);
});

test('Developer can submit completed work with supporting evidence', async () => {
  const task = await createTask(TaskStatus.IN_PROGRESS);

  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  const submission = await submitAssignment(
    assignment._id,
    developerAId,
  );

  assert.equal(
    submission.reviewStatus,
    SubmissionReviewStatus.PENDING,
  );

  assert.equal(
    submission.completionNote,
    'Completed the assigned development work.',
  );

  assert.deepEqual(
    submission.evidenceLinks,
    ['https://example.com/evidence'],
  );

  const updatedAssignment = await TaskAssignment.findById(
    assignment._id,
  );

  assert.equal(
    updatedAssignment?.status,
    TaskAssignmentStatus.SUBMITTED,
  );

  assert.ok(updatedAssignment?.submittedAt);

  const updatedTask = await Task.findById(task._id);

  assert.equal(
    updatedTask?.status,
    TaskStatus.AWAITING_APPROVAL,
  );

  const history = await TaskAssignmentStatusHistory.find({
    assignmentId: assignment._id,
  });

  assert.equal(history.length, 1);
  assert.equal(history[0].newStatus, TaskAssignmentStatus.SUBMITTED);

  const savedSubmissions = await TaskAssignmentSubmission.find({
    assignmentId: assignment._id,
  });

  assert.equal(savedSubmissions.length, 1);

  const auditLog = await ActivityLog.findOne({
    resourceId: assignment._id,
    action: 'TASK_ASSIGNMENT_SUBMITTED',
  });

  assert.ok(auditLog);
});

test('Rejects an empty completion note', async () => {
  const task = await createTask(TaskStatus.IN_PROGRESS);
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await assert.rejects(
    submitAssignment(assignment._id, developerAId, '   '),
    /completion note is required/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );

  const unchanged = await TaskAssignment.findById(assignment._id);
  assert.equal(unchanged?.status, TaskAssignmentStatus.IN_PROGRESS);
});

test('Rejects submission without evidence links', async () => {
  const task = await createTask(TaskStatus.IN_PROGRESS);
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await assert.rejects(
    submitAssignment(assignment._id, developerAId, undefined, []),
    /at least one evidence link is required/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );

  const unchanged = await TaskAssignment.findById(assignment._id);
  assert.equal(unchanged?.status, TaskAssignmentStatus.IN_PROGRESS);
});

test('Rejects invalid and non-HTTP evidence links', async () => {
  const task = await createTask(TaskStatus.IN_PROGRESS);
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await assert.rejects(
    submitAssignment(
      assignment._id,
      developerAId,
      'Completed the work.',
      ['ftp://example.com/evidence'],
    ),
    /valid HTTP or HTTPS URLs/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );

  const unchanged = await TaskAssignment.findById(assignment._id);
  assert.equal(unchanged?.status, TaskAssignmentStatus.IN_PROGRESS);
});

test('Rejects submission by another developer', async () => {
  const task = await createTask(TaskStatus.IN_PROGRESS);
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await assert.rejects(
    submitAssignment(assignment._id, developerBId),
    /only submit their own task assignments/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );

  const unchanged = await TaskAssignment.findById(assignment._id);
  assert.equal(unchanged?.status, TaskAssignmentStatus.IN_PROGRESS);
});

test('Rejects submission by an ADMIN', async () => {
  const task = await createTask(TaskStatus.IN_PROGRESS);
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await assert.rejects(
    submitAssignment(assignment._id, adminId),
    /only active developers can submit task assignments/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );

  const unchanged = await TaskAssignment.findById(assignment._id);
  assert.equal(unchanged?.status, TaskAssignmentStatus.IN_PROGRESS);
});

test('Rejects submission when assignment is not IN_PROGRESS', async () => {
  const task = await createTask();
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.ASSIGNED,
  );

  await assert.rejects(
    submitAssignment(assignment._id, developerAId),
    /only assignments with IN_PROGRESS status can be submitted/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );

  const unchanged = await TaskAssignment.findById(assignment._id);
  assert.equal(unchanged?.status, TaskAssignmentStatus.ASSIGNED);
});

test('Rejects submission after assignment has been unassigned', async () => {
  const task = await createTask(TaskStatus.IN_PROGRESS);
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  assignment.unassignedAt = new Date();
  assignment.unassignedBy = adminId;
  assignment.unassignmentReason = 'Project reassignment.';
  await assignment.save();

  await assert.rejects(
    submitAssignment(assignment._id, developerAId),
    /task assignment is no longer active/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );
});
test('Rejects submission when task is TODO', async () => {
  const task = await createTask(TaskStatus.TODO);
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await assert.rejects(
    submitAssignment(assignment._id, developerAId),
    /only tasks with IN_PROGRESS status can receive submissions/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );
});

test('Rejects submission when task is BLOCKED', async () => {
  const task = await createTask(TaskStatus.BLOCKED);
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await assert.rejects(
    submitAssignment(assignment._id, developerAId),
    /only tasks with IN_PROGRESS status can receive submissions/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );
});

test('Rejects submission when task is AWAITING_APPROVAL', async () => {
  const task = await createTask(TaskStatus.AWAITING_APPROVAL);
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await assert.rejects(
    submitAssignment(assignment._id, developerAId),
    /only tasks with IN_PROGRESS status can receive submissions/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );
});

test('Rejects submission when task is DONE', async () => {
  const task = await createTask(TaskStatus.DONE);
  const assignment = await createAssignment(
    task._id,
    developerAId,
    TaskAssignmentStatus.IN_PROGRESS,
  );

  await assert.rejects(
    submitAssignment(assignment._id, developerAId),
    /only tasks with IN_PROGRESS status can receive submissions/i,
  );

  assert.equal(
    await TaskAssignmentSubmission.countDocuments({
      assignmentId: assignment._id,
    }),
    0,
  );
});
