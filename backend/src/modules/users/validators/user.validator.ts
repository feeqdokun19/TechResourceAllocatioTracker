
import { z } from 'zod';

// Validation for creating a new user
export const createUserSchema = z.object({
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
}).strict();

// Infer the TypeScript type from the validation schema
export type CreateUserInput = z.infer<typeof createUserSchema>;
