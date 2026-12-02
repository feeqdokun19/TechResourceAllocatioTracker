import type { Response } from 'express';
import type { AuthenticatedRequest } from '../../../middleware/auth.middleware.js';
import {
  ResourceProfileAuthorizationError,
} from '../policies/resource-profile.policy.js';

import {
  updateResourceProfileSchema,
} from '../validators/resource-profile.validator.js';

import {
  getResourceProfile,
  updateResourceProfile,
} from '../services/resource-profile.service.js';

const getErrorMessage = (error: unknown): string =>
  error instanceof Error
    ? error.message
    : 'An unexpected error occurred';

export const getResourceProfileController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const authenticatedUser = req.user;

    if (!authenticatedUser) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required',
      });
      return;
    }

    const userId = req.params.userId;

    if (typeof userId !== 'string' || !userId.trim()) {
      res.status(400).json({
        success: false,
        message: 'Invalid user ID',
      });
      return;
    }

    const profile = await getResourceProfile(
      {
        id: authenticatedUser.id,
        role: authenticatedUser.role,
        departmentId: authenticatedUser.departmentId,
        managerScope: authenticatedUser.managerScope,
      },
      userId,
    );

    res.status(200).json({
      success: true,
      message: 'Professional profile retrieved successfully',
      data: profile,
    });
  } catch (error: unknown) {
    const message = getErrorMessage(error);

    if (message === 'Invalid user ID') {
      res.status(400).json({ success: false, message });
      return;
    }

    if (message === 'User not found') {
      res.status(404).json({ success: false, message });
      return;
    }

   if (error instanceof ResourceProfileAuthorizationError) {
      res.status(403).json({ success: false, message });
      return;
    }

    console.error('Get resource profile controller error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve professional profile',
    });
  }
};

export const updateResourceProfileController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const authenticatedUser = req.user;

    if (!authenticatedUser) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required',
      });
      return;
    }

    const userId = req.params.userId;

    if (typeof userId !== 'string' || !userId.trim()) {
      res.status(400).json({
        success: false,
        message: 'Invalid user ID',
      });
      return;
    }

    const validationResult =
      updateResourceProfileSchema.safeParse(req.body);

    if (!validationResult.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validationResult.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });

      return;
    }

    const profile = await updateResourceProfile(
      {
        id: authenticatedUser.id,
        role: authenticatedUser.role,
        departmentId: authenticatedUser.departmentId,
        managerScope: authenticatedUser.managerScope,
      },
      userId,
      validationResult.data,
    );

    res.status(200).json({
      success: true,
      message: 'Professional profile updated successfully',
      data: profile,
    });
  } catch (error: unknown) {
    const message = getErrorMessage(error);

    if (message === 'Invalid user ID') {
      res.status(400).json({ success: false, message });
      return;
    }

    if (message === 'User not found') {
      res.status(404).json({ success: false, message });
      return;
    }

    if (error instanceof ResourceProfileAuthorizationError) {
      res.status(403).json({ success: false, message });
      return;
    }

    console.error('Update resource profile controller error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to update professional profile',
    });
  }
};
