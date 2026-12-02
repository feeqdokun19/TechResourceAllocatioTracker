import mongoose from 'mongoose';

import type { Response } from 'express';

import type {
  AuthenticatedRequest,
} from '../../../middleware/auth.middleware.js';

import {
  grantTaskApprovalDelegation,
  revokeTaskApprovalDelegation,
} from '../../tasks/services/task-approval-delegation.service.js';

import {
  grantTaskApprovalDelegationSchema,
  revokeTaskApprovalDelegationSchema,
} from '../validators/task-approval-delegation.validator.js';

export const grantTaskApprovalDelegationController = async (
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

  const projectId = req.params.projectId;

  if (
    typeof projectId !== 'string' ||
    !mongoose.isValidObjectId(projectId)
  ) {
    res.status(400).json({
      success: false,
      message: 'A valid project ID is required.',
    });
    return;
  }

  const validationResult = grantTaskApprovalDelegationSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Task approval delegation validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const delegation = await grantTaskApprovalDelegation(
      {
        projectId,
        delegatedUserId: validationResult.data.userId,
        actorId: req.user.id,
      },
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    );

    res.status(201).json({
      success: true,
      message: 'Task approval delegation granted successfully.',
      data: { delegation },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '';

    const statusMap: Record<string, number> = {
      'Only the project owner can manage task approval delegations.': 403,
      'Project owner must have an active account and active employment.': 403,
      'Delegation manager not found.': 404,
      'One or more supplied IDs are invalid.': 400,
      'Project not found.': 404,
      'Delegation recipient not found.': 404,
      'Only RESOURCE_MANAGER accounts can receive task approval delegations.': 400,
      'Delegation recipient must have an active account and active employment.': 400,
      'This user already has an active approval delegation for the project.': 409,
    };

    const statusCode = statusMap[message];

    if (statusCode) {
      res.status(statusCode).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Task approval delegation grant failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while granting task approval delegation.',
    });
  }
};

export const revokeTaskApprovalDelegationController = async (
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

  const projectId = req.params.projectId;
  const userId = req.params.userId;

  if (
    typeof projectId !== 'string' ||
    typeof userId !== 'string' ||
    !mongoose.isValidObjectId(projectId) ||
    !mongoose.isValidObjectId(userId)
  ) {
    res.status(400).json({
      success: false,
      message: 'Valid project and user IDs are required.',
    });
    return;
  }

  const validationResult = revokeTaskApprovalDelegationSchema.safeParse({
    revocationReason: req.body?.revocationReason,
  });

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Task approval delegation revocation validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const delegation = await revokeTaskApprovalDelegation(
      {
        projectId,
        delegatedUserId: userId,
        actorId: req.user.id,
        revocationReason: validationResult.data.revocationReason,
      },
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    );

    res.status(200).json({
      success: true,
      message: 'Task approval delegation revoked successfully.',
      data: { delegation },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '';

    const statusMap: Record<string, number> = {
      'Only SUPER_ADMIN and ADMIN can manage task approval delegations.': 403,
      'One or more supplied IDs are invalid.': 400,
      'Project not found.': 404,
      'No active task approval delegation was found for this user and project.': 404,
      'Revocation reason cannot exceed 500 characters.': 400,
    };

    const statusCode = statusMap[message];

    if (statusCode) {
      res.status(statusCode).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Task approval delegation revocation failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while revoking task approval delegation.',
    });
  }
};
