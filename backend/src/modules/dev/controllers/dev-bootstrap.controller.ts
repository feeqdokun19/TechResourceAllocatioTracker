
import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { createInitialSuperAdmin } from '../services/super-admin-bootstrap.service.js';

import User, {
  AccountStatus,
} from '../../users/models/user.model.js';

import { createUser } from '../../users/services/user.service.js';
import { createUserSchema } from '../../users/validators/user.validator.js';

/**
 * Development-only test account bootstrap.
 *
 * Security:
 * - Available only in development.
 * - Requires a private bootstrap secret.
 * - Uses the normal user creation service.
 * - Activates the account only after successful creation.
 * - Never accepts a role from the request.
 */
export const createDevelopmentTestUser = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    if (process.env.NODE_ENV !== 'development') {
      res.status(404).json({
        success: false,
        message: 'Endpoint not found.',
      });
      return;
    }

    const configuredSecret = process.env.DEV_BOOTSTRAP_SECRET;
    const suppliedSecret = req.get('x-dev-bootstrap-secret');

    if (!configuredSecret) {
      res.status(503).json({
        success: false,
        message: 'Development bootstrap is not configured.',
      });
      return;
    }

    if (!suppliedSecret) {
      res.status(401).json({
        success: false,
        message: 'Development bootstrap authentication required.',
      });
      return;
    }

    const expected = Buffer.from(configuredSecret, 'utf8');
    const supplied = Buffer.from(suppliedSecret, 'utf8');

    if (
      expected.length !== supplied.length ||
      !timingSafeEqual(expected, supplied)
    ) {
      res.status(401).json({
        success: false,
        message: 'Invalid development bootstrap credentials.',
      });
      return;
    }

    const validationResult = createUserSchema.safeParse(req.body);

    if (!validationResult.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: validationResult.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    // Create the account using the existing secure user service.
    const createdUser = await createUser(validationResult.data);

    // Activate this development test account.
    const activatedUser = await User.findByIdAndUpdate(
      createdUser._id,
      { accountStatus: AccountStatus.ACTIVE },
      { new: true },
    )
      .select('-passwordHash')
      .lean();

    if (!activatedUser) {
      throw new Error('Test account activation failed.');
    }

    res.status(201).json({
      success: true,
      message: 'Development test account created and activated.',
      data: activatedUser,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'An unexpected error occurred.';

    if (
      message.includes('already exists') ||
      message.includes('already registered')
    ) {
      res.status(409).json({
        success: false,
        message,
      });
      return;
    }

    if (message === 'Invalid department ID') {
      res.status(400).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Development bootstrap error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to create development test account.',
    });
  }
};


/**
 * Creates the initial Super Admin account.
 *
 * Security:
 * - Available only in development.
 * - Requires the private development bootstrap secret.
 * - Can only succeed when no Super Admin exists.
 * - Role and account status are assigned by the service.
 */
export const createDevelopmentSuperAdmin = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    if (process.env.NODE_ENV !== 'development') {
      res.status(404).json({
        success: false,
        message: 'Endpoint not found.',
      });
      return;
    }

    const configuredSecret = process.env.DEV_BOOTSTRAP_SECRET;
    const suppliedSecret = req.get('x-dev-bootstrap-secret');

    if (!configuredSecret) {
      res.status(503).json({
        success: false,
        message: 'Development bootstrap is not configured.',
      });
      return;
    }

    if (!suppliedSecret) {
      res.status(401).json({
        success: false,
        message: 'Development bootstrap authentication required.',
      });
      return;
    }

    const expected = Buffer.from(configuredSecret, 'utf8');
    const supplied = Buffer.from(suppliedSecret, 'utf8');

    if (
      expected.length !== supplied.length ||
      !timingSafeEqual(expected, supplied)
    ) {
      res.status(401).json({
        success: false,
        message: 'Invalid development bootstrap credentials.',
      });
      return;
    }

    const validationResult = createUserSchema.safeParse(req.body);

    if (!validationResult.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: validationResult.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const superAdmin = await createInitialSuperAdmin(
      validationResult.data,
    );

    res.status(201).json({
      success: true,
      message: 'Initial Super Admin account created successfully.',
      data: {
        user: superAdmin,
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'An unexpected error occurred.';

    if (
      message.includes('already exists') ||
      message.includes('already registered')
    ) {
      res.status(409).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Super Admin bootstrap error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to create the initial Super Admin account.',
    });
  }
};


