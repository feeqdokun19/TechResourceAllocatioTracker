import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';

import User, {
  UserRole,
  AccountStatus,
  EmploymentStatus,
} from '../models/user.model.js';

import RefreshToken from '../../auth/models/refresh-token.model.js';

import { ActivityAction } from '../../audit/models/activity-log.model.js';
import { createActivityLog } from '../../audit/services/activity-log.service.js';

interface ResetUserPasswordOptions {
  targetUserId: string;
  actorUserId: string;
  ipAddress?: string;
  userAgent?: string;
}

const SALT_ROUNDS = 12;

export const resetUserPassword = async (
  options: ResetUserPasswordOptions,
) => {
  if (!mongoose.isValidObjectId(options.targetUserId)) {
    throw new Error('Invalid target user ID.');
  }

  if (!mongoose.isValidObjectId(options.actorUserId)) {
    throw new Error('Invalid acting user ID.');
  }

  if (
    new mongoose.Types.ObjectId(options.targetUserId).equals(
      new mongoose.Types.ObjectId(options.actorUserId),
    )
  ) {
    throw new Error('You cannot reset your own password through this endpoint.');
  }

  const temporaryPassword = randomBytes(24).toString('base64url');
  const passwordHash = await bcrypt.hash(
    temporaryPassword,
    SALT_ROUNDS,
  );

  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(async () => {
      // Recheck the administrator's current role and account status.
      const actor = await User.findById(options.actorUserId)
        .session(session);

      if (!actor) {
        throw new Error('Administrator account not found.');
      }

      if (
        actor.accountStatus !== AccountStatus.ACTIVE ||
        actor.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error('Your administrator account is not active.');
      }

      if (
        actor.role !== UserRole.SUPER_ADMIN &&
        actor.role !== UserRole.ADMIN
      ) {
        throw new Error('You do not have permission to reset passwords.');
      }

      const targetUser = await User.findById(options.targetUserId)
        .session(session);

      if (!targetUser) {
        throw new Error('Target user account not found.');
      }

      if (
        actor.role === UserRole.ADMIN &&
        targetUser.role === UserRole.SUPER_ADMIN
      ) {
        throw new Error('ADMIN cannot reset a SUPER_ADMIN password.');
      }

      const now = new Date();

      targetUser.passwordHash = passwordHash;
      targetUser.passwordChangedAt = now;
      targetUser.mustChangePassword = true;
      targetUser.tokenVersion = (targetUser.tokenVersion ?? 0) + 1;

      await targetUser.save({ session });

      // Revoke every active refresh session for the target account.
      await RefreshToken.updateMany(
        {
          userId: targetUser._id,
          revokedAt: null,
        },
        {
          $set: {
            revokedAt: now,
          },
        },
        { session },
      );

      await createActivityLog(
        {
          actorId: actor._id,
          action: ActivityAction.PASSWORD_RESET,
          resourceType: 'USER',
          resourceId: targetUser._id,
          targetUserId: targetUser._id,
          description: `Administrator reset the password for a ${targetUser.role} account.`,
          metadata: {
            targetRole: targetUser.role,
            forcedPasswordChange: true,
          },
          ipAddress: options.ipAddress,
          userAgent: options.userAgent,
        },
        session,
      );

      return {
        userId: targetUser._id.toString(),
        email: targetUser.email,
        firstName: targetUser.firstName,
        lastName: targetUser.lastName,
        role: targetUser.role,
      };
    });

    if (!result) {
      throw new Error('Password reset transaction was not completed.');
    }

    return {
      user: result,
      temporaryPassword,
    };
  } finally {
    await session.endSession();
  }
};
