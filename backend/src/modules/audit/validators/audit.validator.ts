import { z } from 'zod';

import { ActivityAction } from '../models/activity-log.model.js';

const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid MongoDB ID.');

export const listAuditLogsSchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce.number().int().min(1).max(100).default(20),

    action: z.nativeEnum(ActivityAction).optional(),

    resourceType: z.string().trim().min(1).max(80).optional(),

    resourceId: objectIdSchema.optional(),

    actorId: objectIdSchema.optional(),

    targetUserId: objectIdSchema.optional(),

    from: z.string().datetime({ offset: true }).optional(),

    to: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .refine(
    (value) =>
      !value.from ||
      !value.to ||
      new Date(value.from).getTime() <= new Date(value.to).getTime(),
    {
      message: '"from" must be earlier than or equal to "to".',
      path: ['from'],
    },
  );

export type ListAuditLogsInput = z.infer<typeof listAuditLogsSchema>;
