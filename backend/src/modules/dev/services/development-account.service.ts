import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User, { UserRole } from '../../users/models/user.model.js';
import RefreshToken from '../../auth/models/refresh-token.model.js';

export const resetDevelopmentAccountPassword = async (
  email: string,
  newPassword: string,
  allowedRole: UserRole = UserRole.DEVELOPER,
) => {
  const session = await mongoose.startSession();

  let result:
    | {
        email: string;
        passwordChangedAt: Date;
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      const user = await User.findOne({ email })
        .select('+passwordHash')
        .session(session);

      if (!user) {
        throw new Error('User account not found.');
      }

      if (user.role !== allowedRole) {
        throw new Error(
          `Only ${allowedRole} accounts can be reset through this development endpoint.`,
        );
      }

      const now = new Date();

      user.passwordHash = await bcrypt.hash(newPassword, 12);
      user.passwordChangedAt = now;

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

      result = {
        email: user.email,
        passwordChangedAt: now,
      };
    });
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error('Development password reset did not complete.');
  }

  return result;
};
