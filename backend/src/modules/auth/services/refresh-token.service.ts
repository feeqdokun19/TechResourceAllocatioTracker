
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';

import User, {
  AccountStatus,
  EmploymentStatus,
} from '../../users/models/user.model.js';

import RefreshToken from '../models/refresh-token.model.js';

import { AuthError } from '../errors/auth.error.js';

import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from './token.service.js';

function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

type RotationOutcome =
  | {
      status: 'success';
      accessToken: string;
      refreshToken: string;
      user: Record<string, unknown>;
    }
  | {
      status: 'replay';
    }
  | {
      status: 'inactive';
    }
  | {
      status: 'invalid';
    };

export async function rotateRefreshToken(rawToken: string) {
  // Verify the JWT signature, expiry, issuer and token type.
  const payload = verifyRefreshToken(rawToken);

  if (!mongoose.isValidObjectId(payload.sub)) {
    throw new AuthError(
      'INVALID_TOKEN',
      'Invalid refresh token',
      401,
    );
  }

  const userId = new mongoose.Types.ObjectId(payload.sub);
  const tokenHash = hashRefreshToken(rawToken);

  const session = await mongoose.startSession();

  let outcome: RotationOutcome | undefined;

  try {
    await session.withTransaction(async () => {
      const now = new Date();

      const storedToken = await RefreshToken.findOne({
        tokenHash,
        userId,
      })
        .select('+tokenHash')
        .session(session);

      // A validly signed token with no matching database record
      // may have been reused. Revoke all remaining sessions.
      if (!storedToken) {
        await RefreshToken.updateMany(
          { userId, revokedAt: null },
          { $set: { revokedAt: now } },
          { session },
        );

        outcome = { status: 'replay' };
        return;
      }

      // A previously revoked token must never be accepted again.
      if (storedToken.revokedAt) {
        await RefreshToken.updateMany(
          { userId, revokedAt: null },
          { $set: { revokedAt: now } },
          { session },
        );

        outcome = { status: 'replay' };
        return;
      }

      if (storedToken.expiresAt <= now) {
        outcome = { status: 'invalid' };
        return;
      }

      const user = await User.findById(userId).session(session);

      if (!user) {
        outcome = { status: 'invalid' };
        return;
      }

      // Reject refresh tokens issued before a password reset.
      if (payload.tokenVersion !== user.tokenVersion) {
        await RefreshToken.updateMany(
          { userId, revokedAt: null },
          { $set: { revokedAt: now } },
          { session },
        );

        outcome = { status: 'invalid' };
        return;
      }

      // Inactive accounts lose their remaining refresh sessions.
      if (
        user.accountStatus !== AccountStatus.ACTIVE ||
        user.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        await RefreshToken.updateMany(
          { userId, revokedAt: null },
          { $set: { revokedAt: now } },
          { session },
        );

        outcome = { status: 'inactive' };
        return;
      }

      const newAccessToken = generateAccessToken(
        userId.toString(),
        user.tokenVersion,
      );
      const newRefreshToken = generateRefreshToken(
        userId.toString(),
        user.tokenVersion,
      );

      const newPayload = verifyRefreshToken(newRefreshToken);

      if (!newPayload.exp) {
        throw new Error('Refresh token expiration could not be determined');
      }

      // Create the replacement token record inside the transaction.
      const [replacement] = await RefreshToken.create(
        [
          {
            userId,
            tokenHash: hashRefreshToken(newRefreshToken),
            expiresAt: new Date(newPayload.exp * 1000),
          },
        ],
        { session },
      );

      if (!replacement) {
        throw new Error('Failed to create replacement refresh token');
      }

      // Revoke the previous token and link it to its replacement.
      const updateResult = await RefreshToken.updateOne(
        {
          _id: storedToken._id,
          revokedAt: null,
        },
        {
          $set: {
            revokedAt: now,
            replacedByTokenId: replacement._id,
          },
        },
        { session },
      );

      if (updateResult.matchedCount !== 1) {
        throw new Error('Refresh token rotation conflict');
      }

      const {
        passwordHash: _passwordHash,
        ...safeUser
      } = user.toObject();

      outcome = {
        status: 'success',
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        user: safeUser,
      };
    });
  } finally {
    await session.endSession();
  }

  if (!outcome || outcome.status === 'invalid') {
    throw new AuthError(
      'INVALID_TOKEN',
      'Invalid or expired refresh token',
      401,
    );
  }

  if (outcome.status === 'replay') {
    throw new AuthError(
      'TOKEN_REPLAY',
      'Refresh token reuse detected. Please log in again.',
      401,
    );
  }

  if (outcome.status === 'inactive') {
    throw new AuthError(
      'ACCOUNT_INACTIVE',
      'Your account is no longer active. Please contact an administrator.',
      403,
    );
  }

  return {
    accessToken: outcome.accessToken,
    refreshToken: outcome.refreshToken,
    user: outcome.user,
  };
}
