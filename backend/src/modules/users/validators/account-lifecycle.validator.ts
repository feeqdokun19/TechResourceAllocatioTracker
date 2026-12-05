
import { z } from 'zod';

export const accountLifecycleParamsSchema = z
  .object({
    userId: z
      .string()
      .regex(
        /^[a-f\d]{24}$/i,
        'A valid user ID is required.',
      ),
  })
  .strict();

export type AccountLifecycleParams = z.infer<
  typeof accountLifecycleParamsSchema
>;
