
import mongoose from 'mongoose';

import User, {
  UserRole,
  AccountStatus,
} from '../models/user.model.js';

/**
 * Activates a pending ADMIN, MINI_ADMIN, or RESOURCE_MANAGER account.
 *
 * Only SUPER_ADMIN is permitted to perform this operation.
 * Activation metadata is recorded for audit purposes.
 */
export const activateAdministrativeAccount = async (
  targetUserId: string,
  activatedByUserId: string,
  creatorRole: UserRole,
) => {
  if (creatorRole !== UserRole.SUPER_ADMIN) {
    throw new Error(
      'Only SUPER_ADMIN can activate ADMIN, MINI_ADMIN, or RESOURCE_MANAGER accounts.',
    );
  }

  if (!mongoose.isValidObjectId(targetUserId)) {
    throw new Error('Invalid user ID.');
  }

  if (!mongoose.isValidObjectId(activatedByUserId)) {
    throw new Error('Invalid activating user ID.');
  }

  if (targetUserId === activatedByUserId) {
    throw new Error('You cannot activate your own account.');
  }

  const session = await mongoose.startSession();

  try {
    const activatedUser = await session.withTransaction(
      async () => {
        const targetUser = await User.findById(
          targetUserId,
        ).session(session);

        if (!targetUser) {
          throw new Error('User account not found.');
        }

        const permittedRoles = [
          UserRole.ADMIN,
          UserRole.MINI_ADMIN,
          UserRole.RESOURCE_MANAGER,
          UserRole.STAKEHOLDER,
        ];

        if (!permittedRoles.includes(targetUser.role)) {
          throw new Error(
            'This endpoint only supports ADMIN, MINI_ADMIN, RESOURCE_MANAGER, and STAKEHOLDER account activation.'          );
        }

        if (
          targetUser.accountStatus !== AccountStatus.PENDING
        ) {
          throw new Error(
            'Only pending ADMIN, MINI_ADMIN, RESOURCE_MANAGER, or STAKEHOLDER accounts can be activated.',
          );
        }

        targetUser.accountStatus = AccountStatus.ACTIVE;
        targetUser.activatedBy = new mongoose.Types.ObjectId(
          activatedByUserId,
        );
        targetUser.activatedAt = new Date();

        await targetUser.save({ session });

        return targetUser;
      },
    );

    if (!activatedUser) {
      throw new Error(
        'Account activation transaction was not completed.',
      );
    }

    const {
      passwordHash: _passwordHash,
      ...safeUser
    } = activatedUser.toObject();

    return safeUser;
  } finally {
    await session.endSession();
  }
};
