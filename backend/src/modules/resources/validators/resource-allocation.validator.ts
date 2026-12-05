import { z } from 'zod';

export const resourceAllocationIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'A valid allocation ID is required');

const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'A valid ID is required');

// Accept an ISO date (YYYY-MM-DD) or an ISO timestamp.
const dateInputSchema = z.union([
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'A valid ISO date is required')
    .refine((value) => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return date.toISOString().slice(0, 10) === value;
    }, 'A valid calendar date is required')
    .transform((value) => new Date(`${value}T00:00:00.000Z`)),

  z
    .string()
    .datetime({ offset: true })
    .transform((value) => new Date(value)),
]);

const allocatedHoursSchema = z
  .number()
  .positive('Allocated hours must be greater than zero')
  .max(168, 'Allocated hours cannot exceed 168');

export const createResourceAllocationSchema = z
  .object({
    userId: objectIdSchema,
    projectId: objectIdSchema,
    allocatedHours: allocatedHoursSchema,
    startDate: dateInputSchema,
    endDate: dateInputSchema,
  })
  .strict()
  .refine(
    (data) => data.startDate <= data.endDate,
    {
      message: 'End date must be on or after start date.',
      path: ['endDate'],
    },
  );

export const updateResourceAllocationSchema = z
  .object({
    allocatedHours: allocatedHoursSchema.optional(),
    startDate: dateInputSchema.optional(),
    endDate: dateInputSchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.allocatedHours !== undefined ||
      data.startDate !== undefined ||
      data.endDate !== undefined,
    {
      message: 'At least one allocation field must be provided.',
    },
  )
  .refine(
    (data) =>
      data.startDate === undefined ||
      data.endDate === undefined ||
      data.startDate <= data.endDate,
    {
      message: 'End date must be on or after start date.',
      path: ['endDate'],
    },
  );

export const releaseResourceAllocationSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1, 'A release reason is required')
      .max(500, 'Release reason cannot exceed 500 characters'),
  })
  .strict();

export const completeResourceAllocationSchema = z
  .object({})
  .strict();

export type CreateResourceAllocationRequest = z.infer<
  typeof createResourceAllocationSchema
>;

export type UpdateResourceAllocationRequest = z.infer<
  typeof updateResourceAllocationSchema
>;

export type ReleaseResourceAllocationRequest = z.infer<
  typeof releaseResourceAllocationSchema
>;
