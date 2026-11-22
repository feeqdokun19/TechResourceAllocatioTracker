
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';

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

  // Store only the SHA-256 hash, never the raw refresh token.
  await RefreshToken.create({
    userId: user._id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: new Date(verifiedRefreshToken.exp * 1000),
  });

  // Update the user's last successful login.
  user.lastLoginAt = new Date();
  await user.save();

  // Remove the password hash before returning user information.
  const {
    passwordHash: _passwordHash,
    ...safeUser
  } = user.toObject();

  return {
    user: safeUser,
    accessToken,
    refreshToken,
  };
}
