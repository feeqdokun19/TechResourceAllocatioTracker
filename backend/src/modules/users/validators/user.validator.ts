
import { z } from 'zod';

// Shared personal and employment details.
// Used by the development bootstrap workflows.
const userDetailsSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(2, 'First name must contain at least 2 characters')
    .max(60, 'First name cannot exceed 60 characters'),

  lastName: z
    .string()
    .trim()
    .min(2, 'Last name must contain at least 2 characters')
    .max(60, 'Last name cannot exceed 60 characters'),

  email: z
    .string()
    .trim()
    .email('Please provide a valid email address')
    .transform((value) => value.toLowerCase()),

  password: z
    .string()
    .min(12, 'Password must contain at least 12 characters')
    .max(128, 'Password cannot exceed 128 characters'),

  employeeId: z
    .string()
    .trim()
    .min(3, 'Employee ID is required')
    .max(30, 'Employee ID cannot exceed 30 characters'),

  departmentId: z
    .string()
    .nullable()
    .optional(),

  designation: z
    .string()
    .trim()
    .min(2, 'Designation is required')
    .max(100, 'Designation cannot exceed 100 characters'),

  weeklyCapacityHours: z
    .number()
    .min(0, 'Weekly capacity cannot be negative')
    .max(168, 'Weekly capacity cannot exceed 168 hours')
    .default(40),
});

// Existing schema retained for bootstrap compatibility.
// Do not add role or account status here.
export const createUserSchema = userDetailsSchema.strict();

// Schema for authenticated administrative user creation.
// SUPER_ADMIN is deliberately excluded.
// Schema for authenticated administrative user creation.
// SUPER_ADMIN is deliberately excluded.
export const createAdministrativeUserSchema =
  userDetailsSchema
    .extend({
      role: z.enum([
        'ADMIN',
        'MINI_ADMIN',
        'RESOURCE_MANAGER',
        'DEVELOPER',
        'STAKEHOLDER',
      ]),

      managerScope: z
        .enum(['CENTRAL', 'DEPARTMENTAL'])
        .optional(),
    })
    .strict()
    .superRefine((data, ctx) => {
      // Resource Managers must explicitly declare their scope.
      if (
        data.role === 'RESOURCE_MANAGER' &&
        !data.managerScope
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['managerScope'],
          message: 'Manager scope is required for Resource Managers',
        });
      }

      // CENTRAL Resource Managers must not belong to a department.
      if (
        data.role === 'RESOURCE_MANAGER' &&
        data.managerScope === 'CENTRAL' &&
        data.departmentId != null
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['departmentId'],
          message: 'Central Resource Managers cannot belong to a department',
        });
      }

      // DEPARTMENTAL Resource Managers must have a department.
      if (
        data.role === 'RESOURCE_MANAGER' &&
        data.managerScope === 'DEPARTMENTAL' &&
        !data.departmentId
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['departmentId'],
          message: 'A department is required for Departmental Resource Managers',
        });
      }

      // Other roles must not specify manager scope.
      if (
        data.role !== 'RESOURCE_MANAGER' &&
        data.managerScope !== undefined
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['managerScope'],
          message: 'Manager scope is only applicable to Resource Managers',
        });
      }
    });

// Existing bootstrap input type.
export type CreateUserInput = z.infer<typeof createUserSchema>;

// New administrative creation input type.
export type CreateAdministrativeUserInput =
  z.infer<typeof createAdministrativeUserSchema>;
