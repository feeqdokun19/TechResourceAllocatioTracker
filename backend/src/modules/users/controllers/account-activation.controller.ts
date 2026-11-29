
import type { Response } from 'express';

import type {
  AuthenticatedRequest,
} from '../../../middleware/auth.middleware.js';

import { UserRole } from '../models/user.model.js';

import {
  activateAdministrativeAccount,
} from '../services/account-activation.service.js';

export const activateAdministrativeAccountController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const userId = req.params.userId;

    if (typeof userId !== 'string' || !userId.trim()) {
      res.status(400).json({
        success: false,
        message: 'A valid user ID is required.',
      });
      return;
    }

    const user = await activateAdministrativeAccount(
      userId,
      req.user.id,
      req.user.role as UserRole,
    );

    res.status(200).json({
      success: true,
      message: `${user.role} account activated successfully.`,
      data: user,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'An unexpected error occurred';

    if (
      message.includes('Only SUPER_ADMIN') ||
      message.includes('cannot activate your own')
    ) {
      res.status(403).json({
        success: false,
        message,
      });
      return;
    }

    if (
      message.includes('Invalid') ||
      message.includes('not found') ||
      message.includes('only supports') ||
      message.includes('Only pending')
    ) {
      res.status(400).json({
        success: false,
        message,
      });
      return;
    }

    console.error(
      'Account activation controller error:',
      error,
    );

    res.status(500).json({
      success: false,
      message: 'Unable to activate account.',
    });
  }
};
