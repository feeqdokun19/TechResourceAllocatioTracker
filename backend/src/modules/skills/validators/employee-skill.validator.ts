
import { z } from 'zod';

import {
  CompetencyLevel,
  SkillVerificationDecision,
} from '../models/employee-skill.model.js';

export const createEmployeeSkillSchema = z.object({
  competencyLevel: z.nativeEnum(CompetencyLevel),

  notes: z
    .string()
    .trim()
    .max(2000, 'Notes cannot exceed 2000 characters.')
    .optional(),
}).strict();

export const updateEmployeeSkillSchema = z.object({
  competencyLevel: z.nativeEnum(CompetencyLevel).optional(),

  notes: z
    .string()
    .trim()
    .max(2000, 'Notes cannot exceed 2000 characters.')
    .nullable()
    .optional(),
}).strict().refine(
  (data) => Object.keys(data).length > 0,
  'At least one field must be provided for an update.',
);

export const verifyEmployeeSkillSchema = z.object({
  decision: z.nativeEnum(SkillVerificationDecision),

  note: z
    .string()
    .trim()
    .max(1000, 'Verification note cannot exceed 1000 characters.')
    .optional(),
}).strict();

export type CreateEmployeeSkillInput = z.infer<
  typeof createEmployeeSkillSchema
>;

export type UpdateEmployeeSkillInput = z.infer<
  typeof updateEmployeeSkillSchema
>;

export type VerifyEmployeeSkillInput = z.infer<
  typeof verifyEmployeeSkillSchema
>;
