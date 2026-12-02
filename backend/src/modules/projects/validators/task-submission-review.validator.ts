import { z } from 'zod';

export const approveTaskSubmissionSchema = z
  .object({})
  .strict();

export const rejectTaskSubmissionSchema = z
  .object({
    rejectionReason: z
      .string()
      .trim()
      .min(1, 'A rejection reason is required.')
      .max(
        1000,
        'Rejection reason cannot exceed 1000 characters.',
      ),
  })
  .strict();

export type RejectTaskSubmissionInput = z.infer<
  typeof rejectTaskSubmissionSchema
>;
