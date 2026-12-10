import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

import User from '../../users/models/user.model.js';
import RefreshToken from '../models/refresh-token.model.js';
import { AuthError } from '../errors/auth.error.js';
import { ActivityAction } from '../../audit/models/activity-log.model.js';
import { createActivityLog } from '../../audit/services/activity-log.service.js';

import type { ChangePasswordInput } from '../validators/auth.validator.js';

interface ChangePasswordOptions {
  userId: string;
  input: ChangePasswordInput;
  ipAddress?: string;
  userAgent?: string;
}

export async function changeUserPassword(
  options: ChangePasswordOptions,
): Promise<void> {
  if (!mongoose.isValidObjectId(options.userId)) {
    throw new AuthError(
      'INVALID_TOKEN',
      'Invalid authenticated user.',
      401,
    );
  }

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const user = await User.findById(options.userId)
        .select('+passwordHash')
        .session(session);

      if (!user) {
        throw new AuthError(
          'INVALID_TOKEN',
          'Authenticated user could not be found.',
          401,
        );
      }

      const currentPasswordMatches = await bcrypt.compare(
        options.input.currentPassword,
        user.passwordHash,
      );

      if (!currentPasswordMatches) {
        throw new AuthError(
          'INVALID_CREDENTIALS',
          'Current password is incorrect.',
          401,
        );
      }

      if (options.input.currentPassword === options.input.newPassword) {
        throw new AuthError(
          'INVALID_CREDENTIALS',
          'New password must be different from the current password.',
          400,
        );
      }

      const now = new Date();

      user.passwordHash = await bcrypt.hash(options.input.newPassword, 12);
      user.passwordChangedAt = now;
      user.mustChangePassword = false;
      user.tokenVersion += 1;

      await user.save({ session });

      await RefreshToken.updateMany(
        {
          userId: user._id,
          revokedAt: null,
        },
        {
          $set: { revokedAt: now },
        },
        { session },
      );

      await createActivityLog(
        {
          actorId: user._id,
          action: ActivityAction.PASSWORD_CHANGED,
          resourceType: 'USER',
          resourceId: user._id,
          targetUserId: user._id,
          description: 'User changed their account password.',
          ipAddress: options.ipAddress,
          userAgent: options.userAgent,
        },
        session,
      );
    });
  } finally {
    await session.endSession();
  }
}
