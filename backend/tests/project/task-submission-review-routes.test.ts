import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../../src/app.js';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import Project from '../../src/modules/projects/models/project.model.js';

import Task, {
  TaskStatus,
} from '../../src/modules/tasks/models/task.model.js';

import TaskAssignment, {
  TaskAssignmentStatus,
} from '../../src/modules/tasks/models/task-assignment.model.js';

import TaskAssignmentSubmission, {
  SubmissionReviewStatus,
} from '../../src/modules/tasks/models/task-assignment-submission.model.js';

import { generateAccessToken } from '../../src/modules/auth/services/token.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let adminToken: string;
let developerToken: string;
let projectId: mongoose.Types.ObjectId;
let otherProjectId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let sequence = 0;

const createUser = async (role: UserRole) => {
  sequence += 1;
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Review',
    lastName: 'Route Test',
    email: `review-route-${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `REVIEW-ROUTE-${uniqueId}`,
    role,
    designation: 'Review Route Test',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId: null,
  });
};

const createProject = async (ownerId: mongoose.Types.ObjectId) => {
  sequence += 1;

  return Project.create({
    name: `Review Route Project ${sequence}`,
    code: `RRT${sequence}`,
    departmentId: new mongoose.Types.ObjectId(),
    ownerId,
    createdBy: ownerId,
    startDate: new Date('2026-01-01'),
    targetEndDate: new Date('2027-01-01'),
  });
};

const createReviewCase = async () => {
  sequence += 1;

  const task = await Task.create({
    projectId,
    title: `Review Route Task ${sequence}`,
    createdBy: developerId,
    status: TaskStatus.AWAITING_APPROVAL,
  });

  const assignment = await TaskAssignment.create({
    taskId: task._id,
    userId: developerId,
    assignedBy: developerId,
    status: TaskAssignmentStatus.SUBMITTED,
    actualHours: 2,
    assignedAt: new Date(),
    submittedAt: new Date(),
  });

  const submission = await TaskAssignmentSubmission.create({
    assignmentId: assignment._id,
    submittedBy: developerId,
    completionNote: 'Completed work for review.',
    evidenceLinks: ['https://example.com/evidence'],
    submittedAt: new Date(),
    reviewStatus: SubmissionReviewStatus.PENDING,
  });

  return { task, assignment, submission };
};

const reviewUrl = (
  project: mongoose.Types.ObjectId,
  submission: mongoose.Types.ObjectId,
  action: 'approve' | 'reject',
) =>
  `/api/v1/projects/${project}/task-submissions/${submission}/${action}`;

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

  const admin = await createUser(UserRole.ADMIN);
  const developer = await createUser(UserRole.DEVELOPER);

  developerId = developer._id;
  adminToken = generateAccessToken(admin._id.toString());
  developerToken = generateAccessToken(developer._id.toString());

  const project = await createProject(admin._id);
  const otherProject = await createProject(admin._id);

  projectId = project._id;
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

test('rejects unauthenticated approval and rejection requests', async () => {
  const { submission } = await createReviewCase();

  const approval = await request(app)
    .post(reviewUrl(projectId, submission._id, 'approve'))
    .send({});

  const rejection = await request(app)
    .post(reviewUrl(projectId, submission._id, 'reject'))
    .send({ rejectionReason: 'Needs correction.' });

  assert.equal(approval.status, 401);
  assert.equal(rejection.status, 401);
});

test('rejects invalid project and submission URL IDs', async () => {
  const response = await request(app)
    .post(reviewUrl(
      new mongoose.Types.ObjectId('000000000000000000000000'),
      new mongoose.Types.ObjectId('000000000000000000000000'),
      'approve',
    ).replace(
      '000000000000000000000000/task-submissions/000000000000000000000000',
      'invalid-id/task-submissions/invalid-id',
    ))
    .set('Authorization', `Bearer ${adminToken}`)
    .send({});

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects an approval request from a DEVELOPER', async () => {
  const { submission } = await createReviewCase();

  const response = await request(app)
    .post(reviewUrl(projectId, submission._id, 'approve'))
    .set('Authorization', `Bearer ${developerToken}`)
    .send({});

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);

  const unchanged = await TaskAssignmentSubmission.findById(submission._id);
  assert.equal(unchanged?.reviewStatus, SubmissionReviewStatus.PENDING);
});

test('rejects an approval request with an invalid body', async () => {
  const { submission } = await createReviewCase();

  const response = await request(app)
    .post(reviewUrl(projectId, submission._id, 'approve'))
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ rejectionReason: 'Unexpected field.' });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects a rejection request without a reason', async () => {
  const { submission } = await createReviewCase();

  const response = await request(app)
    .post(reviewUrl(projectId, submission._id, 'reject'))
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ rejectionReason: '   ' });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('allows ADMIN to approve a pending submission', async () => {
  const { submission, assignment } = await createReviewCase();

  const response = await request(app)
    .post(reviewUrl(projectId, submission._id, 'approve'))
    .set('Authorization', `Bearer ${adminToken}`)
    .send({});

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(
    response.body.data.submission.reviewStatus,
    SubmissionReviewStatus.APPROVED,
  );

  const updatedAssignment = await TaskAssignment.findById(assignment._id);
  assert.equal(updatedAssignment?.status, TaskAssignmentStatus.COMPLETED);
});

test('allows ADMIN to reject a pending submission with a reason', async () => {
  const { submission, assignment } = await createReviewCase();

  const response = await request(app)
    .post(reviewUrl(projectId, submission._id, 'reject'))
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ rejectionReason: 'Please correct the submitted work.' });

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(
    response.body.data.submission.reviewStatus,
    SubmissionReviewStatus.REJECTED,
  );

  const updatedAssignment = await TaskAssignment.findById(assignment._id);

  assert.equal(updatedAssignment?.status, TaskAssignmentStatus.REJECTED);
  assert.equal(
    updatedAssignment?.rejectionReason,
    'Please correct the submitted work.',
  );
});

test('prevents reviewing a submission through another project', async () => {
  const { submission, assignment } = await createReviewCase();

  const approval = await request(app)
    .post(reviewUrl(otherProjectId, submission._id, 'approve'))
    .set('Authorization', `Bearer ${adminToken}`)
    .send({});

  assert.equal(approval.status, 404);

  const rejection = await request(app)
    .post(reviewUrl(otherProjectId, submission._id, 'reject'))
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ rejectionReason: 'Wrong project test.' });

  assert.equal(rejection.status, 404);

  const unchangedSubmission =
    await TaskAssignmentSubmission.findById(submission._id);

  const unchangedAssignment =
    await TaskAssignment.findById(assignment._id);

  assert.equal(
    unchangedSubmission?.reviewStatus,
    SubmissionReviewStatus.PENDING,
  );

  assert.equal(
    unchangedAssignment?.status,
    TaskAssignmentStatus.SUBMITTED,
  );
});
