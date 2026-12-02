import { z } from 'zod';

export const grantTaskApprovalDelegationSchema = z
  .object({
    userId: z
      .string()
      .regex(
        /^[a-f\d]{24}$/i,
        'A valid RESOURCE_MANAGER user ID is required.',
      ),
  })
  .strict();

export const revokeTaskApprovalDelegationSchema = z
  .object({
    revocationReason: z
      .string()
      .trim()
      .max(
        500,
        'Revocation reason cannot exceed 500 characters.',
      )
      .optional(),
  })
  .strict();

export type GrantTaskApprovalDelegationInput = z.infer<
  typeof grantTaskApprovalDelegationSchema
>;

export type RevokeTaskApprovalDelegationInput = z.infer<
  typeof revokeTaskApprovalDelegationSchema
>;
