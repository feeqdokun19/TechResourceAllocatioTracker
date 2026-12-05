
import type { Response } from 'express';

import type {
  AuthenticatedRequest,
} from '../../../middleware/auth.middleware.js';

import { UserRole } from '../models/user.model.js';

import {
  suspendAccount,
  disableAccount,
  restoreAccount,
} from '../services/account-lifecycle.service.js';

import {
  accountLifecycleParamsSchema,
} from '../validators/account-lifecycle.validator.js';

type AccountLifecycleAction =
  | 'suspend'
  | 'disable'
  | 'restore';

const ACTION_CONFIG = {
  suspend: {
    service: suspendAccount,
    successMessage: 'suspended successfully.',
    errorMessage: 'Unable to suspend account.',
  },
  disable: {
    service: disableAccount,
    successMessage: 'disabled successfully.',
    errorMessage: 'Unable to disable account.',
  },
  restore: {
    service: restoreAccount,
    successMessage: 'restored successfully.',
    errorMessage: 'Unable to restore account.',
  },
} as const;

const manageAccountLifecycleController = async (
  req: AuthenticatedRequest,
  res: Response,
  action: AccountLifecycleAction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const validation = accountLifecycleParamsSchema.safeParse(
      req.params,
    );

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: validation.error.issues[0]?.message ??
          'A valid user ID is required.',
      });
      return;
    }

    const { userId } = validation.data;
    const config = ACTION_CONFIG[action];

    const user = await config.service(
      userId,
      req.user.id,
      req.user.role as UserRole,
    );

    res.status(200).json({
      success: true,
      message: `${user.role} account ${config.successMessage}`,
      data: user,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'An unexpected error occurred';

    if (
      message.includes('Only SUPER_ADMIN') ||
      message.includes('cannot change the status') ||
      message.includes('SUPER_ADMIN account cannot be managed')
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
      message.includes('Only active accounts') ||
      message.includes('Only suspended or disabled')
    ) {
      res.status(400).json({
        success: false,
        message,
      });
      return;
    }

    console.error(
      `Account ${action} controller error:`,
      error,
    );

    res.status(500).json({
      success: false,
      message: ACTION_CONFIG[action].errorMessage,
    });
  }
};

export const suspendAccountController = (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> =>
  manageAccountLifecycleController(req, res, 'suspend');

export const disableAccountController = (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> =>
  manageAccountLifecycleController(req, res, 'disable');

export const restoreAccountController = (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> =>
  manageAccountLifecycleController(req, res, 'restore');
