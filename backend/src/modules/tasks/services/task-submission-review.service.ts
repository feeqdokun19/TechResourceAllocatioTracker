import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../users/models/user.model.js';

import Project from '../../projects/models/project.model.js';

import ProjectPermissionModel, {
  ProjectPermission,
} from '../../projects/models/project-permission.model.js';

import TaskApprovalDelegation from '../models/task-approval-delegation.model.js';

import TaskAssignment, {
  TaskAssignmentStatus,
} from '../models/task-assignment.model.js';

import TaskAssignmentStatusHistory from '../models/task-assignment-status-history.model.js';

import TaskAssignmentSubmission, {
  SubmissionReviewStatus,
} from '../models/task-assignment-submission.model.js';

import TaskStatusHistory from '../models/task-status-history.model.js';

import Task, { TaskStatus } from '../models/task.model.js';

import { ActivityAction } from '../../audit/models/activity-log.model.js';

import { createActivityLog } from '../../audit/services/activity-log.service.js';

import { createNotification } from '../../notifications/services/notification.service.js';

import {
  NotificationCategory,
  NotificationEventType,
} from '../../notifications/models/notification.model.js';

interface ReviewTaskSubmissionInput {
  projectId?: string;
  submissionId: string;
  actorId: string;
  rejectionReason?: string;
}

interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

type ReviewDecision = 'APPROVE' | 'REJECT';

const validateIds = (input: ReviewTaskSubmissionInput) => {
  if (
    !mongoose.isValidObjectId(input.submissionId) ||
    !mongoose.isValidObjectId(input.actorId) ||
    (input.projectId !== undefined &&
      !mongoose.isValidObjectId(input.projectId))
  ) {
    throw new Error('One or more supplied IDs are invalid.');
  }
};

const authorizeReviewer = async (
  actor: InstanceType<typeof User>,
  projectId: mongoose.Types.ObjectId,
  session: mongoose.ClientSession,
) => {
  if (
    actor.accountStatus !== AccountStatus.ACTIVE ||
    actor.employmentStatus !== EmploymentStatus.ACTIVE
  ) {
    throw new Error(
      'Reviewer must have an active account and active employment.',
    );
  }

  if (actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.ADMIN) {
    return;
  }

  if (actor.role === UserRole.RESOURCE_MANAGER) {
    const project = await Project.findById(projectId)
      .select('ownerId')
      .session(session);

    if (!project) {
      throw new Error('Project not found.');
    }

    // The project owner is the primary approver.
    if (project.ownerId.toString() === actor._id.toString()) {
      return;
    }

    // Other RESOURCE_MANAGER accounts require active delegation.
    const delegation = await TaskApprovalDelegation.findOne({
      projectId,
      delegatedUserId: actor._id,
      revokedAt: null,
    }).session(session);

    if (!delegation) {
      throw new Error(
        'RESOURCE_MANAGER requires an active approval delegation for this project.',
      );
    }

    return;
  }
  if (actor.role === UserRole.MINI_ADMIN) {
    const permissions = await ProjectPermissionModel.find({
      projectId,
      userId: actor._id,
      permission: {
        $in: [ProjectPermission.VIEW_PROJECT, ProjectPermission.APPROVE_TASKS],
      },
      revokedAt: null,
    })
      .select('permission')
      .session(session);

    const granted = new Set(permissions.map((item) => item.permission));

    if (
      !granted.has(ProjectPermission.VIEW_PROJECT) ||
      !granted.has(ProjectPermission.APPROVE_TASKS)
    ) {
      throw new Error(
        'MINI_ADMIN requires active VIEW_PROJECT and APPROVE_TASKS permissions for this project.',
      );
    }

    return;
  }

  throw new Error('Your role is not authorized to review task submissions.');
};

const recalculateTaskStatus = async (
  task: InstanceType<typeof Task>,
  actorId: mongoose.Types.ObjectId,
  assignmentId: mongoose.Types.ObjectId,
  submissionId: mongoose.Types.ObjectId,
  reason: string,
  session: mongoose.ClientSession,
  changedAt: Date,
) => {
  const activeAssignments = await TaskAssignment.find({
    taskId: task._id,
    unassignedAt: null,
  })
    .select('status')
    .session(session);

  const allCompleted =
    activeAssignments.length > 0 &&
    activeAssignments.every(
      (item) => item.status === TaskAssignmentStatus.COMPLETED,
    );

  const allSubmittedOrCompleted =
    activeAssignments.length > 0 &&
    activeAssignments.every(
      (item) =>
        item.status === TaskAssignmentStatus.SUBMITTED ||
        item.status === TaskAssignmentStatus.COMPLETED,
    );

  const allBlocked =
    activeAssignments.length > 0 &&
    activeAssignments.every(
      (item) => item.status === TaskAssignmentStatus.BLOCKED,
    );

  let nextStatus: TaskStatus;

  if (allCompleted) {
    nextStatus = TaskStatus.DONE;
  } else if (allSubmittedOrCompleted) {
    nextStatus = TaskStatus.AWAITING_APPROVAL;
  } else if (allBlocked) {
    nextStatus = TaskStatus.BLOCKED;
  } else {
    nextStatus = TaskStatus.IN_PROGRESS;
  }

  const previousStatus = task.status;

  if (previousStatus === nextStatus) {
    return;
  }

  task.status = nextStatus;
  task.completedAt = allCompleted ? changedAt : null;

  await task.save({ session });

  await TaskStatusHistory.create(
    [
      {
        taskId: task._id,
        previousStatus,
        newStatus: nextStatus,
        changedBy: actorId,
        reason,
        changedAt,
      },
    ],
    { session },
  );

  await createActivityLog(
    {
      actorId,
      action: ActivityAction.TASK_STATUS_CHANGED,
      resourceType: 'TASK',
      resourceId: task._id,
      description: `Changed task status from ${previousStatus} to ${nextStatus}: ${task.title}`,
      metadata: {
        previousStatus,
        newStatus: nextStatus,
        assignmentId: assignmentId.toString(),
        submissionId: submissionId.toString(),
      },
    },
    session,
  );
};

const reviewTaskSubmission = async (
  input: ReviewTaskSubmissionInput,
  decision: ReviewDecision,
  requestContext?: RequestContext,
) => {
  validateIds(input);

  const rejectionReason = input.rejectionReason?.trim() ?? '';

  if (decision === 'REJECT' && !rejectionReason) {
    throw new Error('A rejection reason is required.');
  }

  if (rejectionReason.length > 1000) {
    throw new Error('Rejection reason cannot exceed 1000 characters.');
  }

  const session = await mongoose.startSession();

  try {
    let reviewedSubmission: InstanceType<
      typeof TaskAssignmentSubmission
    > | null = null;

    await session.withTransaction(async () => {
      const actor = await User.findById(input.actorId)
        .select('role accountStatus employmentStatus')
        .session(session);

      if (!actor) {
        throw new Error('Reviewer not found.');
      }

      const submission = await TaskAssignmentSubmission.findById(
        input.submissionId,
      ).session(session);

      if (!submission) {
        throw new Error('Task submission not found.');
      }

      if (submission.reviewStatus !== SubmissionReviewStatus.PENDING) {
        throw new Error('Only pending submissions can be reviewed.');
      }

      const assignment = await TaskAssignment.findById(
        submission.assignmentId,
      ).session(session);

      if (!assignment) {
        throw new Error('Task assignment not found.');
      }

      const developer = await User.findById(assignment.userId)
        .select('email')
        .session(session);

      if (!developer) {
        throw new Error('Assigned developer not found.');
      }

      if (assignment.unassignedAt) {
        throw new Error('This task assignment is no longer active.');
      }

      if (assignment.status !== TaskAssignmentStatus.SUBMITTED) {
        throw new Error('Only submitted task assignments can be reviewed.');
      }

      const task = await Task.findById(assignment.taskId).session(session);

      if (!task) {
        throw new Error('Task not found.');
      }

      if (
        input.projectId !== undefined &&
        task.projectId.toString() !== input.projectId
      ) {
        throw new Error('Task submission does not belong to this project.');
      }

      await authorizeReviewer(actor, task.projectId, session);

      if (submission.submittedBy.toString() !== assignment.userId.toString()) {
        throw new Error(
          'Submission owner does not match the assigned developer.',
        );
      }

      if (actor._id.toString() === assignment.userId.toString()) {
        throw new Error('Reviewers cannot review their own submissions.');
      }

      const reviewedAt = new Date();
      const previousAssignmentStatus = assignment.status;

      submission.reviewStatus =
        decision === 'APPROVE'
          ? SubmissionReviewStatus.APPROVED
          : SubmissionReviewStatus.REJECTED;

      submission.reviewedBy = actor._id;
      submission.reviewedAt = reviewedAt;
      submission.rejectionReason =
        decision === 'REJECT' ? rejectionReason : null;

      await submission.save({ session });

      if (decision === 'APPROVE') {
        assignment.status = TaskAssignmentStatus.COMPLETED;
        assignment.completedAt = reviewedAt;
        assignment.rejectionReason = null;
        assignment.rejectedAt = null;
      } else {
        assignment.status = TaskAssignmentStatus.REJECTED;
        assignment.completedAt = null;
        assignment.rejectionReason = rejectionReason;
        assignment.rejectedAt = reviewedAt;
      }

      await assignment.save({ session });

      await TaskAssignmentStatusHistory.create(
        [
          {
            assignmentId: assignment._id,
            previousStatus: previousAssignmentStatus,
            newStatus: assignment.status,
            changedBy: actor._id,
            reason:
              decision === 'APPROVE'
                ? 'Task submission approved.'
                : rejectionReason,
            changedAt: reviewedAt,
          },
        ],
        { session },
      );

      const auditAction =
        decision === 'APPROVE'
          ? ActivityAction.TASK_APPROVED
          : ActivityAction.TASK_REJECTED;

      await createActivityLog(
        {
          actorId: actor._id,
          action: auditAction,
          resourceType: 'TASK_ASSIGNMENT_SUBMISSION',
          resourceId: submission._id,
          targetUserId: assignment.userId,
          description:
            decision === 'APPROVE'
              ? `Approved task submission for: ${task.title}`
              : `Rejected task submission for: ${task.title}`,
          metadata: {
            taskId: task._id.toString(),
            assignmentId: assignment._id.toString(),
            submissionId: submission._id.toString(),
            developerId: assignment.userId.toString(),
            rejectionReason: decision === 'REJECT' ? rejectionReason : null,
          },
          ipAddress: requestContext?.ipAddress,
          userAgent: requestContext?.userAgent,
        },
        session,
      );

      await recalculateTaskStatus(
        task,
        actor._id,
        assignment._id,
        submission._id,
        decision === 'APPROVE'
          ? 'Task status updated following submission approval.'
          : 'Task status updated following submission rejection.',
        session,
        reviewedAt,
      );

      const approved = decision === 'APPROVE';

      const message = approved
        ? `Your submission for task "${task.title}" has been approved.`
        : `Your submission for task "${task.title}" has been rejected. Reason: ${rejectionReason}`;

      await createNotification(
        {
          recipientId: assignment.userId,
          category: NotificationCategory.TASKS,
          eventType: approved
            ? NotificationEventType.TASK_APPROVED
            : NotificationEventType.TASK_REJECTED,
          title: approved
            ? 'Task submission approved'
            : 'Task submission rejected',
          message,
          entityType: 'TASK_ASSIGNMENT_SUBMISSION',
          entityId: submission._id,
          actionUrl: `/tasks/${task._id}`,
          metadata: {
            taskId: task._id.toString(),
            assignmentId: assignment._id.toString(),
            submissionId: submission._id.toString(),
            rejectionReason: approved ? null : rejectionReason,
          },
          idempotencyKey: approved
            ? `task-submission-approved:${submission._id}`
            : `task-submission-rejected:${submission._id}`,
          email: developer.email
            ? {
                recipientEmail: developer.email,
                subject: approved
                  ? 'Your task submission was approved'
                  : 'Your task submission was rejected',
                template: approved
                  ? 'task-submission-approved'
                  : 'task-submission-rejected',
                payload: { text: message },
              }
            : undefined,
        },
        session,
      );

      reviewedSubmission = submission;
    });

    if (!reviewedSubmission) {
      throw new Error('Task submission review failed.');
    }

    return reviewedSubmission;
  } finally {
    await session.endSession();
  }
};

export const approveTaskSubmission = (
  input: ReviewTaskSubmissionInput,
  requestContext?: RequestContext,
) => reviewTaskSubmission(input, 'APPROVE', requestContext);

export const rejectTaskSubmission = (
  input: ReviewTaskSubmissionInput,
  requestContext?: RequestContext,
) => reviewTaskSubmission(input, 'REJECT', requestContext);
