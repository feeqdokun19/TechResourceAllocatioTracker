
import mongoose from 'mongoose';

import User, {
  UserRole,
  AccountStatus,
  EmploymentStatus,
} from '../models/user.model.js';

import { ActivityAction } from '../../audit/models/activity-log.model.js';
import { createActivityLog } from '../../audit/services/activity-log.service.js';

/**
 * Activates a pending account inside an existing MongoDB transaction.
 *
 * The caller owns the session and transaction.
 * The actor is independently verified against the database.
 */
export const activateAdministrativeAccountInSession = async (
  targetUserId: string,
  activatedByUserId: string,
  session: mongoose.ClientSession,
) => {
  if (!mongoose.isValidObjectId(targetUserId)) {
    throw new Error('Invalid user ID.');
  }

  if (!mongoose.isValidObjectId(activatedByUserId)) {
    throw new Error('Invalid activating user ID.');
  }

  if (targetUserId === activatedByUserId) {
    throw new Error('You cannot activate your own account.');
  }

  const activatingUser = await User.findById(
    activatedByUserId,
  ).session(session);

  if (!activatingUser) {
    throw new Error('Activating user account not found.');
  }

  if (
    activatingUser.role !== UserRole.SUPER_ADMIN ||
    activatingUser.accountStatus !== AccountStatus.ACTIVE ||
    activatingUser.employmentStatus !== EmploymentStatus.ACTIVE
  ) {
    throw new Error(
      'Only an active SUPER_ADMIN can activate accounts.',
    );
  }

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
    UserRole.DEVELOPER,
    UserRole.STAKEHOLDER,
  ];

  if (!permittedRoles.includes(targetUser.role)) {
    throw new Error(
      'This endpoint only supports ADMIN, MINI_ADMIN, RESOURCE_MANAGER, DEVELOPER, and STAKEHOLDER account activation.',
    );
  }

  if (targetUser.accountStatus !== AccountStatus.PENDING) {
    throw new Error(
      'Only pending administrative accounts can be activated.',
    );
  }

  targetUser.accountStatus = AccountStatus.ACTIVE;
  targetUser.activatedBy = new mongoose.Types.ObjectId(
    activatedByUserId,
  );
  targetUser.activatedAt = new Date();

  await targetUser.save({ session });

  await createActivityLog(
    {
      actorId: new mongoose.Types.ObjectId(activatedByUserId),
      action: ActivityAction.ACCOUNT_ACTIVATED,
      resourceType: 'USER',
      resourceId: targetUser._id,
      targetUserId: targetUser._id,
      description: `${targetUser.role} account activated.`,
      metadata: {
        role: targetUser.role,
        previousAccountStatus: AccountStatus.PENDING,
        newAccountStatus: AccountStatus.ACTIVE,
      },
    },
    session,
  );

  return targetUser;
};

/**
 * Activates a pending administrative account.
 *
 * Only SUPER_ADMIN is permitted to perform this operation.
 * Account activation and its audit record are committed
 * within the same MongoDB transaction.
 */
export const activateAdministrativeAccount = async (
  targetUserId: string,
  activatedByUserId: string,
  creatorRole: UserRole,
) => {
  if (creatorRole !== UserRole.SUPER_ADMIN) {
    throw new Error(
      'Only SUPER_ADMIN can activate administrative accounts.',
    );
  }

  const session = await mongoose.startSession();

  try {
    const activatedUser = await session.withTransaction(
      async () =>
        activateAdministrativeAccountInSession(
          targetUserId,
          activatedByUserId,
          session,
        ),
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
