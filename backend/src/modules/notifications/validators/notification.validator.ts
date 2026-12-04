import { z } from 'zod';

const categoryPreferencesSchema = z
  .object({
    PROJECTS: z.boolean().optional(),
    TASKS: z.boolean().optional(),
    RESOURCE_ALLOCATIONS: z.boolean().optional(),
    SKILLS: z.boolean().optional(),
    SYSTEM: z.boolean().optional(),
  })
  .strict();

export const updateNotificationPreferencesSchema = z
  .object({
    inApp: categoryPreferencesSchema.optional(),
    email: categoryPreferencesSchema.optional(),
  })
  .strict()
  .refine(
    (value) => {
      const hasInAppChanges =
        value.inApp !== undefined && Object.keys(value.inApp).length > 0;

      const hasEmailChanges =
        value.email !== undefined && Object.keys(value.email).length > 0;

      return hasInAppChanges || hasEmailChanges;
    },
    {
      message: 'Provide at least one notification preference to update',
    },
  );

export type UpdateNotificationPreferencesRequest = z.infer<
  typeof updateNotificationPreferencesSchema
>;
