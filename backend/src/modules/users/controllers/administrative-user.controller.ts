import { UserRole } from '../models/user.model.js';
import type { Response } from 'express';

import type { AuthenticatedRequest } from '../../../middleware/auth.middleware.js';

import {
  createAdministrativeUserSchema,
} from '../validators/user.validator.js';

import {
  createAdministrativeUser,
} from '../services/administrative-user.service.js';

export const createAdministrativeUserController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    // Ensure the request has an authenticated user.
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    // Validate the submitted account details.
    const validationResult =
      createAdministrativeUserSchema.safeParse(req.body);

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

    // Create the account using the authenticated creator's role.
    const user = await createAdministrativeUser(
      validationResult.data,
      req.user.role as UserRole,
      req.user.id,
    );

    res.status(201).json({
      success: true,
      message: 'User account created successfully',
      data: user,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'An unexpected error occurred';

    if (
      message.includes('already exists') ||
      message.includes('already registered') ||
      message.includes('maximum number')
    ) {
      res.status(409).json({
        success: false,
        message,
      });
      return;
    }

    if (
      message.includes('permission to create') ||
      message.includes('not have permission')
    ) {
      res.status(403).json({
        success: false,
        message,
      });
      return;
    }

    if (
      message === 'Invalid department ID' ||
      message.includes('Department does not exist') ||
      message.includes('Central Resource Managers') ||
      message.includes('department is required')
    ) {
      res.status(400).json({
        success: false,
        message,
      });
      return;
    }

    console.error(
      'Create administrative user controller error:',
      error,
    );

    res.status(500).json({
      success: false,
      message: 'Unable to create user account',
    });
  }
};
