import mongoose from 'mongoose';

import User, {
  UserRole,
  AccountStatus,
} from '../models/user.model.js';

import RefreshToken from '../../auth/models/refresh-token.model.js';

import { ActivityAction } from '../../audit/models/activity-log.model.js';
import { createActivityLog } from '../../audit/services/activity-log.service.js';

type AccountLifecycleOperation =
  | 'SUSPEND'
  | 'DISABLE'
  | 'RESTORE';

const ACCOUNT_LIFECYCLE_CONFIG = {
  SUSPEND: {
    action: ActivityAction.ACCOUNT_SUSPENDED,
    newStatus: AccountStatus.SUSPENDED,
    description: 'Account suspended.',
  },
  DISABLE: {
    action: ActivityAction.ACCOUNT_DISABLED,
    newStatus: AccountStatus.DISABLED,
    description: 'Account disabled.',
  },
  RESTORE: {
    action: ActivityAction.ACCOUNT_RESTORED,
    newStatus: AccountStatus.ACTIVE,
    description: 'Account restored.',
  },
} as const;

const manageAccountLifecycle = async (
  targetUserId: string,
  actorUserId: string,
  actorRole: UserRole,
  operation: AccountLifecycleOperation,
) => {
  if (actorRole !== UserRole.SUPER_ADMIN) {
    throw new Error(
      'Only SUPER_ADMIN can manage account status.',
    );
  }

  if (!mongoose.isValidObjectId(targetUserId)) {
    throw new Error('Invalid user ID.');
  }

  if (!mongoose.isValidObjectId(actorUserId)) {
    throw new Error('Invalid acting user ID.');
  }

  if (targetUserId === actorUserId) {
    throw new Error(
      'You cannot change the status of your own account.',
    );
  }

  const config = ACCOUNT_LIFECYCLE_CONFIG[operation];
  const session = await mongoose.startSession();

  try {
    const updatedUser = await session.withTransaction(
      async () => {
        const targetUser = await User.findById(
          targetUserId,
        ).session(session);

        if (!targetUser) {
          throw new Error('User account not found.');
        }

        if (targetUser.role === UserRole.SUPER_ADMIN) {
          throw new Error(
            'The SUPER_ADMIN account cannot be managed through this endpoint.',
          );
        }

        const previousStatus = targetUser.accountStatus;

        if (operation === 'RESTORE') {
          if (
            previousStatus !== AccountStatus.SUSPENDED &&
            previousStatus !== AccountStatus.DISABLED
          ) {
            throw new Error(
              'Only suspended or disabled accounts can be restored.',
            );
          }
        } else if (previousStatus !== AccountStatus.ACTIVE) {
          const operationLabel = {
            SUSPEND: 'suspended',
            DISABLE: 'disabled',
            RESTORE: 'restored',
          }[operation];

          throw new Error(
            `Only active accounts can be ${operationLabel}.`,
          );
        }

        const now = new Date();

        targetUser.accountStatus = config.newStatus;

        await targetUser.save({ session });

        if (operation !== 'RESTORE') {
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
        }

        await createActivityLog(
          {
            actorId: new mongoose.Types.ObjectId(
              actorUserId,
            ),
            action: config.action,
            resourceType: 'USER',
            resourceId: targetUser._id,
            targetUserId: targetUser._id,
            description: `${targetUser.role} account ${config.description.toLowerCase()}`,
            metadata: {
              role: targetUser.role,
              previousAccountStatus: previousStatus,
              newAccountStatus: config.newStatus,
            },
          },
          session,
        );

        return targetUser;
      },
    );

    if (!updatedUser) {
      throw new Error(
        'Account lifecycle transaction was not completed.',
      );
    }

    const {
      passwordHash: _passwordHash,
      ...safeUser
    } = updatedUser.toObject();

    return safeUser;
  } finally {
    await session.endSession();
  }
};

export const suspendAccount = (
  targetUserId: string,
  actorUserId: string,
  actorRole: UserRole,
) =>
  manageAccountLifecycle(
    targetUserId,
    actorUserId,
    actorRole,
    'SUSPEND',
  );

export const disableAccount = (
  targetUserId: string,
  actorUserId: string,
  actorRole: UserRole,
) =>
  manageAccountLifecycle(
    targetUserId,
    actorUserId,
    actorRole,
    'DISABLE',
  );

export const restoreAccount = (
  targetUserId: string,
  actorUserId: string,
  actorRole: UserRole,
) =>
  manageAccountLifecycle(
    targetUserId,
    actorUserId,
    actorRole,
    'RESTORE',
  );
