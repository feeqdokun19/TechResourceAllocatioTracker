import mongoose from 'mongoose';

import type { Response } from 'express';

import type {
  AuthenticatedRequest,
} from '../../../middleware/auth.middleware.js';

import {
  approveTaskSubmission,
  rejectTaskSubmission,
} from '../../tasks/services/task-submission-review.service.js';

import {
  approveTaskSubmissionSchema,
  rejectTaskSubmissionSchema,
} from '../validators/task-submission-review.validator.js';

const getReviewErrorStatus = (message: string): number => {
  const notFoundMessages = [
    'Reviewer not found.',
    'Task submission not found.',
    'Task assignment not found.',
    'Task not found.',
    'Task submission does not belong to this project.',
  ];

  if (notFoundMessages.includes(message)) {
    return 404;
  }

  const conflictMessages = [
    'Only pending submissions can be reviewed.',
    'This task assignment is no longer active.',
    'Only submitted task assignments can be reviewed.',
    'Submission owner does not match the assigned developer.',
  ];

  if (conflictMessages.includes(message)) {
    return 409;
  }

  const forbiddenMessages = [
    'Reviewer must have an active account and active employment.',
    'RESOURCE_MANAGER requires an active approval delegation for this project.',
    'MINI_ADMIN requires active VIEW_PROJECT and APPROVE_TASKS permissions for this project.',
    'Your role is not authorized to review task submissions.',
  ];

  if (forbiddenMessages.includes(message)) {
    return 403;
  }

  const badRequestMessages = [
    'One or more supplied IDs are invalid.',
    'A rejection reason is required.',
    'Rejection reason cannot exceed 1000 characters.',
  ];

  if (badRequestMessages.includes(message)) {
    return 400;
  }

  return 500;
};

export const approveTaskSubmissionController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: 'Authentication is required.',
    });
    return;
  }

  const { projectId, submissionId } = req.params;

  if (
    typeof projectId !== 'string' ||
    typeof submissionId !== 'string' ||
    !mongoose.isValidObjectId(projectId) ||
    !mongoose.isValidObjectId(submissionId)
  ) {
    res.status(400).json({
      success: false,
      message: 'Valid project and submission IDs are required.',
    });
    return;
  }

  const validationResult = approveTaskSubmissionSchema.safeParse(
    req.body ?? {},
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Task submission approval validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const submission = await approveTaskSubmission(
      {
        projectId,
        submissionId,
        actorId: req.user.id,
      },
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    );

    res.status(200).json({
      success: true,
      message: 'Task submission approved successfully.',
      data: { submission },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '';
    const statusCode = getReviewErrorStatus(message);

    if (statusCode !== 500) {
      res.status(statusCode).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Task submission approval failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while approving the task submission.',
    });
  }
};

export const rejectTaskSubmissionController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: 'Authentication is required.',
    });
    return;
  }

  const { projectId, submissionId } = req.params;

  if (
    typeof projectId !== 'string' ||
    typeof submissionId !== 'string' ||
    !mongoose.isValidObjectId(projectId) ||
    !mongoose.isValidObjectId(submissionId)
  ) {
    res.status(400).json({
      success: false,
      message: 'Valid project and submission IDs are required.',
    });
    return;
  }

  const validationResult = rejectTaskSubmissionSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Task submission rejection validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const submission = await rejectTaskSubmission(
      {
        projectId,
        submissionId,
        actorId: req.user.id,
        rejectionReason: validationResult.data.rejectionReason,
      },
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    );

    res.status(200).json({
      success: true,
      message: 'Task submission rejected successfully.',
      data: { submission },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '';
    const statusCode = getReviewErrorStatus(message);

    if (statusCode !== 500) {
      res.status(statusCode).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Task submission rejection failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while rejecting the task submission.',
    });
  }
};
