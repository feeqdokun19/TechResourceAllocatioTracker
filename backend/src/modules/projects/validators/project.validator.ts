
import { z } from 'zod';

const projectStatusValues = [
  'PLANNING',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
] as const;

const projectPriorityValues = [
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL',
] as const;

export const createProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, 'Project name must contain at least 3 characters')
      .max(150, 'Project name cannot exceed 150 characters'),

    code: z
      .string()
      .trim()
      .min(2, 'Project code must contain at least 2 characters')
      .max(30, 'Project code cannot exceed 30 characters')
      .regex(
        /^[A-Za-z0-9_-]+$/,
        'Project code can only contain letters, numbers, hyphens and underscores',
      )
      .transform((value) => value.toUpperCase()),

    description: z
      .string()
      .trim()
      .max(2000, 'Project description cannot exceed 2000 characters')
      .optional(),

    departmentId: z
      .string()
      .regex(
        /^[a-f\d]{24}$/i,
        'A valid department ID is required',
      ),

    ownerId: z
      .string()
      .regex(
        /^[a-f\d]{24}$/i,
        'A valid project owner ID is required',
      ),

    startDate: z.coerce.date(),

    targetEndDate: z.coerce.date(),

    priority: z
      .enum(projectPriorityValues)
      .optional(),
  })
  .strict()
  .refine(
    (data) => data.targetEndDate >= data.startDate,
    {
      message: 'Target end date cannot be earlier than start date',
      path: ['targetEndDate'],
    },
  );

export type CreateProjectInput = z.infer<
  typeof createProjectSchema
>;

export const updateProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, 'Project name must contain at least 3 characters')
      .max(150, 'Project name cannot exceed 150 characters')
      .optional(),

    description: z
      .string()
      .trim()
      .max(2000, 'Project description cannot exceed 2000 characters')
      .optional(),

    startDate: z.coerce.date().optional(),

    targetEndDate: z.coerce.date().optional(),

    priority: z
      .enum(projectPriorityValues)
      .optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    'At least one project field must be provided for update',
  )
  .refine(
    (data) =>
      !data.startDate ||
      !data.targetEndDate ||
      data.targetEndDate >= data.startDate,
    {
      message: 'Target end date cannot be earlier than start date',
      path: ['targetEndDate'],
    },
  );

export type UpdateProjectInput = z.infer<
  typeof updateProjectSchema
>;


export const addProjectMemberSchema = z
  .object({
    userId: z
      .string()
      .regex(
        /^[a-f\d]{24}$/i,
        'A valid developer user ID is required',
      ),
  })
  .strict();

export type AddProjectMemberInput = z.infer<
  typeof addProjectMemberSchema
>;