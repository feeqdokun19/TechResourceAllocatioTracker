
import type { Request, Response } from 'express';

import { createUserSchema } from '../validators/user.validator.js';
import { createUser } from '../services/user.service.js';

/**
 * Create a new user account.
 *
 * Responsibilities:
 * 1. Validate incoming request data.
 * 2. Pass validated data to the User Service.
 * 3. Return the created user.
 * 4. Handle validation and service errors.
 */
export const createUserController = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    // Validate the incoming request body.
    const validationResult = createUserSchema.safeParse(req.body);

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

    // Create the user through the service layer.
    const user = await createUser(validationResult.data);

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
      message === 'A user with this email already exists' ||
      message === 'This employee ID is already registered' ||
      message === 'Email or employee ID is already registered'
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

    console.error('Create user controller error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to create user account',
    });
  }
};
