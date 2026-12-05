import { z } from 'zod';

export const createDepartmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Department name must contain at least 2 characters')
    .max(100, 'Department name cannot exceed 100 characters'),

  code: z
    .string()
    .trim()
    .min(2, 'Department code must contain at least 2 characters')
    .max(15, 'Department code cannot exceed 15 characters')
    .regex(
      /^[A-Za-z0-9_-]+$/,
      'Department code can only contain letters, numbers, hyphens and underscores',
    )
    .transform((value) => value.toUpperCase()),

  description: z
    .string()
    .trim()
    .max(500, 'Description cannot exceed 500 characters')
    .optional(),
}).strict();

export type CreateDepartmentInput = z.infer<
  typeof createDepartmentSchema
>;


 
export const updateDepartmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Department name must contain at least 2 characters')
    .max(100, 'Department name cannot exceed 100 characters')
    .optional(),

  code: z
    .string()
    .trim()
    .min(2, 'Department code must contain at least 2 characters')
    .max(15, 'Department code cannot exceed 15 characters')
    .regex(
      /^[A-Za-z0-9_-]+$/,
      'Department code can only contain letters, numbers, hyphens and underscores',
    )
    .transform((value) => value.toUpperCase())
    .optional(),

  description: z
    .string()
    .trim()
    .max(500, 'Description cannot exceed 500 characters')
    .optional(),

  status: z
    .enum(['ACTIVE', 'INACTIVE'])
    .optional(),
})
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    'At least one department field must be provided for update',
  );

export type UpdateDepartmentInput = z.infer<
  typeof updateDepartmentSchema
>;

export const appointDepartmentHeadSchema = z
  .object({
    userId: z
      .string()
      .regex(/^[a-fA-F0-9]{24}$/, 'Invalid user ID.'),
  })
  .strict();

export type AppointDepartmentHeadInput = z.infer<
  typeof appointDepartmentHeadSchema
>;
