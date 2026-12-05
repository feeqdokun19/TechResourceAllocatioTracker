import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../users/models/user.model.js';

import type { CreateUserInput } from '../../users/validators/user.validator.js';

import { createUser } from '../../users/services/user.service.js';

import {
  activateAdministrativeAccountInSession,
} from '../../users/services/account-activation.service.js';

/**
 * Creates and activates a development test-user account atomically.
 *
 * The account is created as a DEVELOPER and initially PENDING.
 * An active SUPER_ADMIN must authorize activation.
 *
 * Account creation, activation, and audit logging share one
 * MongoDB transaction.
 */
export const createDevelopmentTestUser = async (
  input: CreateUserInput,
) => {
  const session = await mongoose.startSession();

  try {
    const activatedUser = await session.withTransaction(
      async () => {
        const superAdmin = await User.findOne({
          role: UserRole.SUPER_ADMIN,
          accountStatus: AccountStatus.ACTIVE,
          employmentStatus: EmploymentStatus.ACTIVE,
        })
          .select('_id')
          .session(session);

        if (!superAdmin) {
          throw new Error(
            'An active SUPER_ADMIN account is required before creating development test accounts.',
          );
        }

        const createdUser = await createUser(input, session);

        return activateAdministrativeAccountInSession(
          createdUser._id.toString(),
          superAdmin._id.toString(),
          session,
        );
      },
    );

    if (!activatedUser) {
      throw new Error(
        'Development test-user creation transaction was not completed.',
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
