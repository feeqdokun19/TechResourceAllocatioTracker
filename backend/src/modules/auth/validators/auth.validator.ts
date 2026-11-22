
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
