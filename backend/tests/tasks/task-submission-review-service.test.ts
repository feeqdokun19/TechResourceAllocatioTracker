import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import Project from '../../src/modules/projects/models/project.model.js';

import ProjectPermissionModel, {
  ProjectPermission,
} from '../../src/modules/projects/models/project-permission.model.js';

import TaskApprovalDelegation from '../../src/modules/tasks/models/task-approval-delegation.model.js';

import Task, {
  TaskStatus,
} from '../../src/modules/tasks/models/task.model.js';

import TaskAssignment, {
  TaskAssignmentStatus,
} from '../../src/modules/tasks/models/task-assignment.model.js';

import TaskAssignmentSubmission, {
  SubmissionReviewStatus,
} from '../../src/modules/tasks/models/task-assignment-submission.model.js';

import TaskAssignmentStatusHistory from '../../src/modules/tasks/models/task-assignment-status-history.model.js';
import TaskStatusHistory from '../../src/modules/tasks/models/task-status-history.model.js';

import ActivityLog, {
  ActivityAction,
} from '../../src/modules/audit/models/activity-log.model.js';

import {
  updateTaskAssignmentStatus,
  submitTaskAssignment,
} from '../../src/modules/tasks/services/task.service.js';

import {
  approveTaskSubmission,
  rejectTaskSubmission,
} from '../../src/modules/tasks/services/task-submission-review.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const TEST_URI = process.env.TRAT_TEST_MONGODB_URI;

if (!TEST_URI) {
  throw new Error('TRAT_TEST_MONGODB_URI is not configured.');
}

const parsedTestUri = new URL(TEST_URI);

if (
  parsedTestUri.pathname.replace('/', '') !== TEST_DATABASE ||
  parsedTestUri.searchParams.get('replicaSet') !== 'rs0'
) {
  throw new Error(
    `Unsafe test database configuration. Expected ${TEST_DATABASE} with replicaSet=rs0.`,
  );
}

const objectId = () => new mongoose.Types.ObjectId();

let projectId: mongoose.Types.ObjectId;
let otherProjectId: mongoose.Types.ObjectId;

let superAdminId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let miniAdminId: mongoose.Types.ObjectId;
let resourceManagerId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let stakeholderId: mongoose.Types.ObjectId;
let suspendedAdminId: mongoose.Types.ObjectId;
let inactiveEmployeeAdminId: mongoose.Types.ObjectId;

let sequence = 0;

async function createUser(
  role: UserRole,
  options: {
    accountStatus?: AccountStatus;
    employmentStatus?: EmploymentStatus;
  } = {},
) {
  sequence += 1;

  return User.create({
    firstName: 'Review',
    lastName: `Tester${sequence}`,
    email: `review-tester-${sequence}@example.com`,
    passwordHash: 'test-password-hash',
    employeeId: `REVIEW-${sequence}`,
    role,
    designation: 'Test Role',
    accountStatus: options.accountStatus ?? AccountStatus.ACTIVE,
    employmentStatus:
      options.employmentStatus ?? EmploymentStatus.ACTIVE,
  });
}

async function createProject(ownerId: mongoose.Types.ObjectId) {
  sequence += 1;

  return Project.create({
    name: `Review Test Project ${sequence}`,
    code: `REV${sequence}`,
    departmentId: objectId(),
    ownerId,
    createdBy: ownerId,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
  });
}

async function createReviewCase(
  targetProjectId = projectId,
) {
  const task = await Task.create({
    projectId: targetProjectId,
    title: `Review Test Task ${++sequence}`,
    createdBy: adminId,
    status: TaskStatus.AWAITING_APPROVAL,
  });

  const assignment = await TaskAssignment.create({
    taskId: task._id,
    userId: developerId,
    assignedBy: adminId,
    status: TaskAssignmentStatus.SUBMITTED,
    actualHours: 2,
    assignedAt: new Date(),
    submittedAt: new Date(),
  });

  const submission = await TaskAssignmentSubmission.create({
    assignmentId: assignment._id,
    submittedBy: developerId,
    completionNote: 'Task completed for review.',
    evidenceLinks: ['https://example.com/evidence'],
    submittedAt: new Date(),
    reviewStatus: SubmissionReviewStatus.PENDING,
  });

  return { task, assignment, submission };
}

function reviewInput(
  submissionId: mongoose.Types.ObjectId,
  actorId: mongoose.Types.ObjectId,
) {
  return { submissionId: submissionId.toString(), actorId: actorId.toString() };
}

async function grantPermission(permission: ProjectPermission) {
  await ProjectPermissionModel.create({
    projectId,
    userId: miniAdminId,
    permission,
    grantedBy: adminId,
    grantedAt: new Date(),
  });
}

async function clearMiniAdminPermissions() {
  await ProjectPermissionModel.deleteMany({
    projectId,
    userId: miniAdminId,
  });
}

async function clearResourceManagerDelegations() {
  await TaskApprovalDelegation.deleteMany({
    delegatedUserId: resourceManagerId,
  });
}

async function grantResourceManagerDelegation(
  delegatedProjectId = projectId,
) {
  await TaskApprovalDelegation.create({
    projectId: delegatedProjectId,
    delegatedUserId: resourceManagerId,
    grantedBy: adminId,
    grantedAt: new Date(),
  });
}

before(async () => {
  console.log('SETUP 1: Connecting to MongoDB');
  await mongoose.connect(TEST_URI!);
  console.log('SETUP 2: Connected; dropping test database');
  await mongoose.connection.dropDatabase();
  console.log('SETUP 3: Test database dropped');

  console.log('SETUP 4: Creating fixture users');
  const superAdmin = await createUser(UserRole.SUPER_ADMIN);
  const admin = await createUser(UserRole.ADMIN);
  const miniAdmin = await createUser(UserRole.MINI_ADMIN);
  const resourceManager = await createUser(UserRole.RESOURCE_MANAGER);
  const developer = await createUser(UserRole.DEVELOPER);
  const stakeholder = await createUser(UserRole.STAKEHOLDER);

  const suspendedAdmin = await createUser(UserRole.ADMIN, {
    accountStatus: AccountStatus.SUSPENDED,
  });

  const inactiveEmployeeAdmin = await createUser(UserRole.ADMIN, {
    employmentStatus: EmploymentStatus.INACTIVE,
  });

  superAdminId = superAdmin._id;
  adminId = admin._id;
  miniAdminId = miniAdmin._id;
  resourceManagerId = resourceManager._id;
  developerId = developer._id;
  stakeholderId = stakeholder._id;
  suspendedAdminId = suspendedAdmin._id;
  inactiveEmployeeAdminId = inactiveEmployeeAdmin._id;

  console.log('SETUP 5: Creating projects');
  const project = await createProject(adminId);
  const otherProject = await createProject(adminId);

  projectId = project._id;
  otherProjectId = otherProject._id;

  console.log('SETUP 6: Synchronizing indexes');
  await Promise.all([
    User.syncIndexes(),
    Project.syncIndexes(),
    ProjectPermissionModel.syncIndexes(),
    TaskApprovalDelegation.syncIndexes(),
    Task.syncIndexes(),
    TaskAssignment.syncIndexes(),
    TaskAssignmentSubmission.syncIndexes(),
    TaskAssignmentStatusHistory.syncIndexes(),
    TaskStatusHistory.syncIndexes(),
  ]);
  console.log('SETUP 7: Index synchronization complete');
});

after(async () => {
  console.log('CLEANUP 1: Dropping test database');
  await mongoose.connection.dropDatabase();
  console.log('CLEANUP 2: Test database dropped');
  await mongoose.disconnect();
  console.log('CLEANUP 3: MongoDB disconnected');
});

test('diagnostic: review test database setup completes', () => {
  assert.equal(mongoose.connection.readyState, 1);
});

// ------------------------------------------------------------
// Core approval and rejection tests
// ------------------------------------------------------------

test('cannot approve or reject a submission through another project', async () => {
  const approvalCase = await createReviewCase();

  await assert.rejects(
    () =>
      approveTaskSubmission({
        ...reviewInput(approvalCase.submission._id, adminId),
        projectId: otherProjectId.toString(),
      }),
    /Task submission does not belong to this project\./,
  );

  const approvalSubmission = await TaskAssignmentSubmission.findById(
    approvalCase.submission._id,
  );
  const approvalAssignment = await TaskAssignment.findById(
    approvalCase.assignment._id,
  );

  assert.equal(
    approvalSubmission?.reviewStatus,
    SubmissionReviewStatus.PENDING,
  );
  assert.equal(
    approvalAssignment?.status,
    TaskAssignmentStatus.SUBMITTED,
  );

  const rejectionCase = await createReviewCase();

  await assert.rejects(
    () =>
      rejectTaskSubmission({
        ...reviewInput(rejectionCase.submission._id, adminId),
        projectId: otherProjectId.toString(),
        rejectionReason: 'Incorrect project scope test.',
      }),
    /Task submission does not belong to this project\./,
  );

  const rejectionSubmission = await TaskAssignmentSubmission.findById(
    rejectionCase.submission._id,
  );
  const rejectionAssignment = await TaskAssignment.findById(
    rejectionCase.assignment._id,
  );

  assert.equal(
    rejectionSubmission?.reviewStatus,
    SubmissionReviewStatus.PENDING,
  );
  assert.equal(
    rejectionAssignment?.status,
    TaskAssignmentStatus.SUBMITTED,
  );
});

test('SUPER_ADMIN can approve a submitted task', async () => {
  const { task, assignment, submission } = await createReviewCase();

  await approveTaskSubmission(reviewInput(submission._id, superAdminId));

  const updatedSubmission = await TaskAssignmentSubmission.findById(submission._id);
  const updatedAssignment = await TaskAssignment.findById(assignment._id);
  const updatedTask = await Task.findById(task._id);

  assert.equal(updatedSubmission?.reviewStatus, SubmissionReviewStatus.APPROVED);
  assert.equal(updatedAssignment?.status, TaskAssignmentStatus.COMPLETED);
  assert.equal(updatedTask?.status, TaskStatus.DONE);
});

test('ADMIN can approve a submitted task', async () => {
  const { submission, assignment } = await createReviewCase();

  await approveTaskSubmission(reviewInput(submission._id, adminId));

  const updatedSubmission = await TaskAssignmentSubmission.findById(submission._id);
  const updatedAssignment = await TaskAssignment.findById(assignment._id);

  assert.equal(updatedSubmission?.reviewStatus, SubmissionReviewStatus.APPROVED);
  assert.equal(updatedAssignment?.status, TaskAssignmentStatus.COMPLETED);
});

test('project-owner RESOURCE_MANAGER can approve without delegation', async () => {
  const ownerProject = await createProject(resourceManagerId);
  const { submission } = await createReviewCase(ownerProject._id);

  await clearResourceManagerDelegations();

  await approveTaskSubmission(
    reviewInput(submission._id, resourceManagerId),
  );

  const updated = await TaskAssignmentSubmission.findById(submission._id);

  assert.equal(updated?.reviewStatus, SubmissionReviewStatus.APPROVED);
});

test('RESOURCE_MANAGER can approve with active project delegation', async () => {
  await clearResourceManagerDelegations();
  await grantResourceManagerDelegation();

  const { submission } = await createReviewCase();

  await approveTaskSubmission(
    reviewInput(submission._id, resourceManagerId),
  );

  const updated = await TaskAssignmentSubmission.findById(submission._id);

  assert.equal(updated?.reviewStatus, SubmissionReviewStatus.APPROVED);
});

test('RESOURCE_MANAGER cannot approve without project delegation', async () => {
  await clearResourceManagerDelegations();

  const { submission } = await createReviewCase();

  await assert.rejects(() =>
    approveTaskSubmission(
      reviewInput(submission._id, resourceManagerId),
    ),
  );
});

test('RESOURCE_MANAGER cannot use delegation from another project', async () => {
  await clearResourceManagerDelegations();
  await grantResourceManagerDelegation(otherProjectId);

  const { submission } = await createReviewCase();

  await assert.rejects(() =>
    approveTaskSubmission(
      reviewInput(submission._id, resourceManagerId),
    ),
  );
});

test('MINI_ADMIN can approve with VIEW_PROJECT and APPROVE_TASKS', async () => {
  await clearMiniAdminPermissions();
  await grantPermission(ProjectPermission.VIEW_PROJECT);
  await grantPermission(ProjectPermission.APPROVE_TASKS);

  const { submission } = await createReviewCase();

  await approveTaskSubmission(reviewInput(submission._id, miniAdminId));

  const updated = await TaskAssignmentSubmission.findById(submission._id);

  assert.equal(updated?.reviewStatus, SubmissionReviewStatus.APPROVED);
});

test('MINI_ADMIN cannot approve without VIEW_PROJECT', async () => {
  await clearMiniAdminPermissions();
  await grantPermission(ProjectPermission.APPROVE_TASKS);

  const { submission } = await createReviewCase();

  await assert.rejects(() =>
    approveTaskSubmission(reviewInput(submission._id, miniAdminId)),
  );
});

test('MINI_ADMIN cannot approve without APPROVE_TASKS', async () => {
  await clearMiniAdminPermissions();
  await grantPermission(ProjectPermission.VIEW_PROJECT);

  const { submission } = await createReviewCase();

  await assert.rejects(() =>
    approveTaskSubmission(reviewInput(submission._id, miniAdminId)),
  );
});

test('MANAGE_TASKS alone does not grant approval authority', async () => {
  await clearMiniAdminPermissions();
  await grantPermission(ProjectPermission.VIEW_PROJECT);
  await grantPermission(ProjectPermission.MANAGE_TASKS);

  const { submission } = await createReviewCase();

  await assert.rejects(() =>
    approveTaskSubmission(reviewInput(submission._id, miniAdminId)),
  );
});

test('reviewers cannot approve or reject their own submissions', async () => {
  const { submission } = await createReviewCase();

  const developer = await User.findById(developerId);

  assert.ok(developer);

  // Temporarily give the submission owner an authorized reviewer role.
  developer.role = UserRole.ADMIN;
  await developer.save();

  try {
    await assert.rejects(
      () =>
        approveTaskSubmission(
          reviewInput(submission._id, developerId),
        ),
      /Reviewers cannot review their own submissions/,
    );

    await assert.rejects(
      () =>
        rejectTaskSubmission({
          ...reviewInput(submission._id, developerId),
          rejectionReason: 'Attempted self-review.',
        }),
      /Reviewers cannot review their own submissions/,
    );

    const unchanged = await TaskAssignmentSubmission.findById(
      submission._id,
    );

    assert.equal(
      unchanged?.reviewStatus,
      SubmissionReviewStatus.PENDING,
    );
  } finally {
    // Restore the original role for subsequent tests.
    developer.role = UserRole.DEVELOPER;
    await developer.save();
  }
});

test('DEVELOPER cannot approve a task submission', async () => {
  const { submission } = await createReviewCase();

  await assert.rejects(() =>
    approveTaskSubmission(reviewInput(submission._id, developerId)),
  );
});

test('STAKEHOLDER cannot approve a task submission', async () => {
  const { submission } = await createReviewCase();

  await assert.rejects(() =>
    approveTaskSubmission(reviewInput(submission._id, stakeholderId)),
  );
});

test('suspended ADMIN cannot approve a task submission', async () => {
  const { submission } = await createReviewCase();

  await assert.rejects(() =>
    approveTaskSubmission(reviewInput(submission._id, suspendedAdminId)),
  );
});

test('ADMIN with inactive employment cannot approve a task submission', async () => {
  const { submission } = await createReviewCase();

  await assert.rejects(() =>
    approveTaskSubmission(
      reviewInput(submission._id, inactiveEmployeeAdminId),
    ),
  );
});

test('rejection requires a reason', async () => {
  const { submission } = await createReviewCase();

  await assert.rejects(() =>
    rejectTaskSubmission(reviewInput(submission._id, adminId)),
  );
});

test('ADMIN can reject with a reason and return assignment for correction', async () => {
  const { task, assignment, submission } = await createReviewCase();

  const reason = 'Please correct the incomplete implementation.';

  await rejectTaskSubmission({
    ...reviewInput(submission._id, adminId),
    rejectionReason: reason,
  });

  const updatedSubmission = await TaskAssignmentSubmission.findById(submission._id);
  const updatedAssignment = await TaskAssignment.findById(assignment._id);
  const updatedTask = await Task.findById(task._id);

  assert.equal(updatedSubmission?.reviewStatus, SubmissionReviewStatus.REJECTED);
  assert.equal(updatedSubmission?.rejectionReason, reason);
  assert.equal(updatedAssignment?.status, TaskAssignmentStatus.REJECTED);
  assert.equal(updatedAssignment?.rejectionReason, reason);
  assert.equal(updatedTask?.status, TaskStatus.IN_PROGRESS);

  const history = await TaskAssignmentStatusHistory.findOne({
    assignmentId: assignment._id,
    newStatus: TaskAssignmentStatus.REJECTED,
  });

  assert.ok(history);
});

test('an already rejected submission cannot be reviewed again', async () => {
  const { submission } = await createReviewCase();
  const input = reviewInput(submission._id, adminId);

  await rejectTaskSubmission({
    ...input,
    rejectionReason: 'Please correct the work.',
  });

  await assert.rejects(() => approveTaskSubmission(input));
});

test('submission cannot be approved when its assignment is not SUBMITTED', async () => {
  const { submission, assignment } = await createReviewCase();

  assignment.status = TaskAssignmentStatus.IN_PROGRESS;
  await assignment.save();

  await assert.rejects(() =>
    approveTaskSubmission(reviewInput(submission._id, adminId)),
  );
});

// ------------------------------------------------------------
// Resubmission and audit history tests
// ------------------------------------------------------------

test('developer can correct a rejected assignment and resubmit it', async () => {
  const { assignment, submission } = await createReviewCase();

  await rejectTaskSubmission({
    ...reviewInput(submission._id, adminId),
    rejectionReason: 'Please correct the implementation.',
  });

  await updateTaskAssignmentStatus(
    {
      assignmentId: assignment._id.toString(),
      status: TaskAssignmentStatus.IN_PROGRESS,
      reason: 'Developer is correcting the rejected work.',
    },
    developerId.toString(),
  );

  const newSubmission = await submitTaskAssignment(
    {
      assignmentId: assignment._id.toString(),
      completionNote: 'Corrected implementation submitted for review.',
      evidenceLinks: ['https://example.com/corrected-evidence'],
    },
    developerId.toString(),
  );

  assert.notEqual(
    newSubmission._id.toString(),
    submission._id.toString(),
  );

  assert.equal(
    newSubmission.reviewStatus,
    SubmissionReviewStatus.PENDING,
  );

  const updatedAssignment = await TaskAssignment.findById(assignment._id);

  assert.equal(
    updatedAssignment?.status,
    TaskAssignmentStatus.SUBMITTED,
  );
});

test('resubmission preserves the original rejected submission', async () => {
  const { assignment, submission } = await createReviewCase();

  await rejectTaskSubmission({
    ...reviewInput(submission._id, adminId),
    rejectionReason: 'Please provide better evidence.',
  });

  await updateTaskAssignmentStatus(
    {
      assignmentId: assignment._id.toString(),
      status: TaskAssignmentStatus.IN_PROGRESS,
    },
    developerId.toString(),
  );

  await submitTaskAssignment(
    {
      assignmentId: assignment._id.toString(),
      completionNote: 'Updated work and evidence.',
      evidenceLinks: ['https://example.com/updated-evidence'],
    },
    developerId.toString(),
  );

  const originalSubmission = await TaskAssignmentSubmission.findById(
    submission._id,
  );

  const allSubmissions = await TaskAssignmentSubmission.find({
    assignmentId: assignment._id,
  }).sort({ submittedAt: 1 });

  assert.equal(
    originalSubmission?.reviewStatus,
    SubmissionReviewStatus.REJECTED,
  );

  assert.equal(allSubmissions.length, 2);
  assert.equal(
    allSubmissions[0]?.reviewStatus,
    SubmissionReviewStatus.REJECTED,
  );
  assert.equal(
    allSubmissions[1]?.reviewStatus,
    SubmissionReviewStatus.PENDING,
  );
});

test('approval creates a TASK_APPROVED audit record', async () => {
  const { submission, assignment } = await createReviewCase();

  await approveTaskSubmission(
    reviewInput(submission._id, adminId),
    {
      ipAddress: '127.0.0.1',
      userAgent: 'TRAT-Test-Agent',
    },
  );

  const audit = await ActivityLog.findOne({
    action: ActivityAction.TASK_APPROVED,
    resourceId: submission._id,
  });

  assert.ok(audit);
  assert.equal(audit.actorId.toString(), adminId.toString());
  assert.equal(audit.targetUserId?.toString(), developerId.toString());
  assert.equal(audit.resourceType, 'TASK_ASSIGNMENT_SUBMISSION');
  assert.equal(audit.metadata?.assignmentId, assignment._id.toString());
  assert.equal(audit.ipAddress, '127.0.0.1');
  assert.equal(audit.userAgent, 'TRAT-Test-Agent');
});

test('rejection creates a TASK_REJECTED audit record with its reason', async () => {
  const { submission, assignment } = await createReviewCase();

  const reason = 'The submitted evidence is incomplete.';

  await rejectTaskSubmission(
    {
      ...reviewInput(submission._id, adminId),
      rejectionReason: reason,
    },
    {
      ipAddress: '127.0.0.1',
      userAgent: 'TRAT-Test-Agent',
    },
  );

  const audit = await ActivityLog.findOne({
    action: ActivityAction.TASK_REJECTED,
    resourceId: submission._id,
  });

  assert.ok(audit);
  assert.equal(audit.actorId.toString(), adminId.toString());
  assert.equal(audit.targetUserId?.toString(), developerId.toString());
  assert.equal(audit.resourceType, 'TASK_ASSIGNMENT_SUBMISSION');
  assert.equal(audit.metadata?.assignmentId, assignment._id.toString());
  assert.equal(audit.metadata?.rejectionReason, reason);
  assert.equal(audit.ipAddress, '127.0.0.1');
  assert.equal(audit.userAgent, 'TRAT-Test-Agent');
});
