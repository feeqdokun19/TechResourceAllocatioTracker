import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';

import User, {
  AccountStatus,
  EmploymentStatus,
} from '../../users/models/user.model.js';

import PasswordResetToken from '../models/password-reset-token.model.js';
import RefreshToken from '../models/refresh-token.model.js';
import EmailOutbox from '../../notifications/models/email-outbox.model.js';

import { NotificationEventType } from '../../notifications/models/notification.model.js';
import { EmailOutboxStatus } from '../../notifications/models/email-outbox.model.js';

import { AuthError } from '../errors/auth.error.js';
import { ActivityAction } from '../../audit/models/activity-log.model.js';
import { createActivityLog } from '../../audit/services/activity-log.service.js';

import type {
  ForgotPasswordInput,
  ResetPasswordInput,
} from '../validators/auth.validator.js';

const RESET_TOKEN_EXPIRY_MS = 30 * 60 * 1000;

const GENERIC_REQUEST_MESSAGE =
  'If an account exists for that email address, a password reset link will be sent.';

interface RequestPasswordResetOptions {
  input: ForgotPasswordInput;
}

interface ResetPasswordOptions {
  input: ResetPasswordInput;
  ipAddress?: string;
  userAgent?: string;
}

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export async function requestPasswordReset(
  options: RequestPasswordResetOptions,
): Promise<string> {
  const frontendResetUrl = process.env.PASSWORD_RESET_URL;

  if (!frontendResetUrl) {
    throw new Error('PASSWORD_RESET_URL is not configured.');
  }

  const resetUrl = new URL(frontendResetUrl);

  if (
    !['http:', 'https:'].includes(resetUrl.protocol) ||
    resetUrl.username ||
    resetUrl.password
  ) {
    throw new Error('PASSWORD_RESET_URL is invalid.');
  }

  const user = await User.findOne({
    email: options.input.email,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
  });

  // Do not reveal whether an email address belongs to an account.
  if (!user) {
    return GENERIC_REQUEST_MESSAGE;
  }

  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RESET_TOKEN_EXPIRY_MS);

  const resetLink = new URL(resetUrl.toString());
  resetLink.searchParams.set('token', rawToken);

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      // Invalidate previously issued reset tokens for this user.
      await PasswordResetToken.deleteMany(
        { userId: user._id, usedAt: null },
        { session },
      );

      await PasswordResetToken.create(
        [
          {
            userId: user._id,
            tokenHash,
            expiresAt,
            usedAt: null,
          },
        ],
        { session },
      );

      const text = [
        'We received a request to reset your TRAT password.',
        '',
        'Use the link below to choose a new password:',
        resetLink.toString(),
        '',
        'This link expires in 30 minutes and can only be used once.',
        'If you did not request this change, you can ignore this email.',
      ].join('\n');

      const html = `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033">
          <h2>Password reset request</h2>
          <p>We received a request to reset your TRAT password.</p>
          <p>
            <a href="${resetLink.toString()}"
               style="display:inline-block;padding:12px 20px;
                      background:#172b4d;color:#ffffff;
                      text-decoration:none;border-radius:5px">
              Reset password
            </a>
          </p>
          <p>This link expires in 30 minutes and can only be used once.</p>
          <p>If you did not request this change, you can ignore this email.</p>
        </div>
      `;

      await EmailOutbox.findOneAndUpdate(
        {
          userId: user._id,
          idempotencyKey: `password-reset:${tokenHash}`,
        },
        {
          $setOnInsert: {
            userId: user._id,
            recipientEmail: user.email,
            eventType: NotificationEventType.PASSWORD_RESET_REQUESTED,
            subject: 'Reset your TRAT password',
            template: 'PASSWORD_RESET',
            payload: { text, html },
            status: EmailOutboxStatus.PENDING,
            idempotencyKey: `password-reset:${tokenHash}`,
          },
        },
        {
          upsert: true,
          returnDocument: 'after',
          setDefaultsOnInsert: true,
          runValidators: true,
          session,
        },
      );
    });
  } finally {
    await session.endSession();
  }

  return GENERIC_REQUEST_MESSAGE;
}

export async function resetUserPassword(
  options: ResetPasswordOptions,
): Promise<void> {
  const tokenHash = hashToken(options.input.token);
  const now = new Date();

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const resetToken = await PasswordResetToken.findOne({
        tokenHash,
        usedAt: null,
        expiresAt: { $gt: now },
      }).session(session);

      if (!resetToken) {
        throw new AuthError(
          'INVALID_TOKEN',
          'This password reset link is invalid or has expired.',
          400,
        );
      }

      const user = await User.findOne({
        _id: resetToken.userId,
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
      }).session(session);

      if (!user) {
        throw new AuthError(
          'INVALID_TOKEN',
          'This password reset link is invalid or has expired.',
          400,
        );
      }

      user.passwordHash = await bcrypt.hash(
        options.input.newPassword,
        12,
      );

      user.passwordChangedAt = now;
      user.mustChangePassword = false;
      user.tokenVersion += 1;

      await user.save({ session });

      resetToken.usedAt = now;
      await resetToken.save({ session });

      // Invalidate all outstanding refresh sessions.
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

      // Invalidate any other outstanding password reset links.
      await PasswordResetToken.updateMany(
        {
          userId: user._id,
          _id: { $ne: resetToken._id },
          usedAt: null,
        },
        {
          $set: { usedAt: now },
        },
        { session },
      );

      await createActivityLog(
        {
          actorId: user._id,
          action: ActivityAction.PASSWORD_RESET,
          resourceType: 'USER',
          resourceId: user._id,
          targetUserId: user._id,
          description: 'User reset their password using the self-service password recovery process.',
          ipAddress: options.ipAddress,
          userAgent: options.userAgent,
        },
        session,
      );
    });
  } finally {
    await session.endSession();
  }
}
