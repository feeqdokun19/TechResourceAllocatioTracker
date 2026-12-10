import type { Response } from 'express';

import type { AuthenticatedRequest } from '../../../middleware/auth.middleware.js';

import { resetUserPassword } from '../services/password-reset.service.js';

export const resetUserPasswordController = async (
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

    const targetUserId = req.params.userId;

    if (typeof targetUserId !== 'string' || !targetUserId.trim()) {
      res.status(400).json({
        success: false,
        message: 'A valid target user ID is required.',
      });
      return;
    }

    const result = await resetUserPassword({
      targetUserId,
      actorUserId: req.user.id,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    res.status(200).json({
      success: true,
      message: 'Password reset successfully. The user must change this temporary password after signing in.',
      data: result,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'An unexpected error occurred.';

    if (
      message === 'Invalid target user ID.' ||
      message === 'Invalid acting user ID.' ||
      message.includes('cannot reset your own password')
    ) {
      res.status(400).json({
        success: false,
        message,
      });
      return;
    }

    if (
      message.includes('permission') ||
      message.includes('ADMIN cannot reset') ||
      message.includes('administrator account is not active')
    ) {
      res.status(403).json({
        success: false,
        message,
      });
      return;
    }

    if (
      message === 'Administrator account not found.' ||
      message === 'Target user account not found.'
    ) {
      res.status(404).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Password reset controller error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to reset user password.',
    });
  }
};
