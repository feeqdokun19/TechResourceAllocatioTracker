
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';

import RefreshToken from '../models/refresh-token.model.js';
import { AuthError } from '../errors/auth.error.js';
import { verifyRefreshToken } from './token.service.js';

function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function logoutUser(rawToken: string): Promise<void> {
  if (!rawToken) {
    throw new AuthError(
      'INVALID_TOKEN',
      'Refresh token is required',
      401,
    );
  }

  // Verify the refresh token before attempting database operations.
  const payload = verifyRefreshToken(rawToken);

  // Validate the user ID before querying MongoDB.
  if (!mongoose.isValidObjectId(payload.sub)) {
    throw new AuthError(
      'INVALID_TOKEN',
      'Invalid refresh token',
      401,
    );
  }

  const tokenHash = hashRefreshToken(rawToken);

  // Revoke the matching active token.
  // Repeated logout requests are harmless because already-revoked
  // tokens simply produce no additional database changes.
  await RefreshToken.updateOne(
    {
      userId: new mongoose.Types.ObjectId(payload.sub),
      tokenHash,
      revokedAt: null,
    },
    {
      $set: {
        revokedAt: new Date(),
      },
    },
  );
}
