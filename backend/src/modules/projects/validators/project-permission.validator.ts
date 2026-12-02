
import { z } from 'zod';

const projectPermissionValues = [
  'VIEW_PROJECT',
  'UPDATE_PROJECT_DETAILS',
  'UPDATE_PROJECT_PROGRESS',
  'MANAGE_PROJECT_MEMBERS',
  'MANAGE_TASKS',
  'APPROVE_TASKS',
] as const;

export const grantProjectPermissionSchema = z
  .object({
    userId: z
      .string()
      .regex(
        /^[a-f\d]{24}$/i,
        'A valid permission recipient ID is required',
      ),

    permission: z.enum(projectPermissionValues),
  })
  .strict();

export const revokeProjectPermissionSchema = z
  .object({
    permission: z.enum(projectPermissionValues),

    revocationReason: z
      .string()
      .trim()
      .max(500, 'Revocation reason cannot exceed 500 characters')
      .optional(),
  })
  .strict();

export type GrantProjectPermissionInput = z.infer<
  typeof grantProjectPermissionSchema
>;

export type RevokeProjectPermissionInput = z.infer<
  typeof revokeProjectPermissionSchema
>;
