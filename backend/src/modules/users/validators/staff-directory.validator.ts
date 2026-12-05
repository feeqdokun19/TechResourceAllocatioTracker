import { z } from "zod";

import {
  AvailabilityStatus,
  EmploymentStatus,
  UserRole,
} from "../models/user.model.js";

const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Must be a valid MongoDB ID.");

export const listStaffDirectorySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce.number().int().min(1).max(100).default(20),

    search: z.string().trim().min(1).max(100).optional(),

    departmentId: objectIdSchema.optional(),

    role: z.nativeEnum(UserRole).optional(),

    availabilityStatus: z.nativeEnum(AvailabilityStatus).optional(),

    employmentStatus: z
      .nativeEnum(EmploymentStatus)
      .default(EmploymentStatus.ACTIVE),
  })
  .strict();

export type ListStaffDirectoryInput = z.infer<typeof listStaffDirectorySchema>;
