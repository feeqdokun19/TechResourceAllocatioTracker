
import { z } from 'zod';

/**
 * Login validation schema.
 */
export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Please provide a valid email address')
    .transform((value) => value.toLowerCase()),

  password: z
    .string()
    .min(1, 'Password is required')
    .max(128, 'Invalid password'),
}).strict();

/**
 * Refresh-token validation schema.
 */
export const refreshTokenSchema = z.object({
  refreshToken: z
    .string()
    .min(1, 'Refresh token is required'),
}).strict();

/**
 * TypeScript types inferred from the schemas.
 */
export type LoginInput = z.infer<typeof loginSchema>;

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;


/**
 * Change-password validation schema.
 */
export const changePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, 'Current password is required')
    .max(128, 'Invalid current password'),

  newPassword: z
    .string()
    .min(12, 'New password must contain at least 12 characters')
    .max(128, 'New password must not exceed 128 characters'),
}).strict().refine(
  (value) => value.currentPassword !== value.newPassword,
  {
    message: 'New password must be different from the current password',
    path: ['newPassword'],
  },
);

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/**
 * Forgot-password request validation.
 */
export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Please provide a valid email address')
    .transform((value) => value.toLowerCase()),
}).strict();

/**
 * Password-reset submission validation.
 */
export const resetPasswordSchema = z.object({
  token: z
    .string()
    .min(32, 'Invalid or expired password reset link')
    .max(256, 'Invalid or expired password reset link'),

  newPassword: z
    .string()
    .min(12, 'New password must contain at least 12 characters')
    .max(128, 'New password must not exceed 128 characters'),

  confirmPassword: z
    .string()
    .min(1, 'Please confirm your new password')
    .max(128, 'Invalid password confirmation'),
}).strict().refine(
  (value) => value.newPassword === value.confirmPassword,
  {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  },
);

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
