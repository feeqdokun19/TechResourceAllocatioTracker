
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
} from '../../users/models/user.model.js';

import RefreshToken from '../models/refresh-token.model.js';

import { AuthError } from '../errors/auth.error.js';

import type { LoginInput } from '../validators/auth.validator.js';

import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from './token.service.js';

function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function loginUser(input: LoginInput) {
  const user = await User.findOne({
    email: input.email,
  }).select('+passwordHash');

  // Keep the response identical for unknown email and incorrect password.
  if (!user) {
    throw new AuthError(
      'INVALID_CREDENTIALS',
      'Invalid email or password',
      401,
    );
  }

  const passwordMatches = await bcrypt.compare(
    input.password,
    user.passwordHash,
  );

  if (!passwordMatches) {
    throw new AuthError(
      'INVALID_CREDENTIALS',
      'Invalid email or password',
      401,
    );
  }

  // Only active accounts belonging to active employees can log in.
  if (
    user.accountStatus !== AccountStatus.ACTIVE ||
    user.employmentStatus !== EmploymentStatus.ACTIVE
  ) {
    throw new AuthError(
      'ACCOUNT_INACTIVE',
      'Your account is not active or your employment status does not permit access.',
      403,
    );
  }

  // Generate both tokens.
  const accessToken = generateAccessToken(user._id.toString());
  const refreshToken = generateRefreshToken(user._id.toString());

  // Verify the generated refresh token to obtain its expiry.
  const verifiedRefreshToken = verifyRefreshToken(refreshToken);

  if (!verifiedRefreshToken.exp) {
    throw new Error('Refresh token expiration could not be determined');
  }

  const refreshTokenExpiresAt = new Date(
    verifiedRefreshToken.exp * 1000,
  );

 // Store the refresh token and update lastLoginAt atomically.
const session = await mongoose.startSession();

let safeUser;

try {
  safeUser = await session.withTransaction(async () => {
    // Recheck the account inside the transaction.
    const currentUser = await User.findById(user._id).session(session);

    if (!currentUser) {
      throw new AuthError(
        'INVALID_CREDENTIALS',
        'Invalid email or password',
        401,
      );
    }

    if (
      currentUser.accountStatus !== AccountStatus.ACTIVE ||
      currentUser.employmentStatus !== EmploymentStatus.ACTIVE
    ) {
      throw new AuthError(
        'ACCOUNT_INACTIVE',
        'Your account is not active or your employment status does not permit access.',
        403,
      );
    }

    await RefreshToken.create(
      [
        {
          userId: currentUser._id,
          tokenHash: hashRefreshToken(refreshToken),
          expiresAt: refreshTokenExpiresAt,
                },
      ],
      { session },
    );

    currentUser.lastLoginAt = new Date();
    await currentUser.save({ session });

    const {
      passwordHash: _passwordHash,
      ...safeUserData
    } = currentUser.toObject();

    return safeUserData;
  });
} finally {
  await session.endSession();
}

if (!safeUser) {
  throw new Error('Login transaction was not completed.');
}

  return {
    user: safeUser,
    accessToken,
    refreshToken,
  };
}
