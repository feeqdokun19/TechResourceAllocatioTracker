import { z } from "zod";

import {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from "../models/user.model.js";

export const listManagedAccountsSchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).max(100).optional(),
    role: z.nativeEnum(UserRole).optional(),
    accountStatus: z.nativeEnum(AccountStatus).optional(),
    employmentStatus: z.nativeEnum(EmploymentStatus).optional(),
  })
  .strict();

export type ListManagedAccountsInput = z.infer<
  typeof listManagedAccountsSchema
>;
