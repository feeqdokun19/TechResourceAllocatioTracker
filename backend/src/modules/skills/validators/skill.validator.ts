
import { z } from 'zod';

import {
  SkillCategory,
  SkillStatus,
} from '../models/skill.model.js';

export const createSkillSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Skill name must contain at least 2 characters.')
    .max(100, 'Skill name cannot exceed 100 characters.'),

  category: z.nativeEnum(SkillCategory),

  description: z
    .string()
    .trim()
    .max(1000, 'Description cannot exceed 1000 characters.')
    .optional(),
}).strict();

export const updateSkillSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Skill name must contain at least 2 characters.')
    .max(100, 'Skill name cannot exceed 100 characters.')
    .optional(),

  category: z.nativeEnum(SkillCategory).optional(),

  description: z
    .string()
    .trim()
    .max(1000, 'Description cannot exceed 1000 characters.')
    .nullable()
    .optional(),

  status: z.nativeEnum(SkillStatus).optional(),
}).strict().refine(
  (data) => Object.keys(data).length > 0,
  'At least one field must be provided for an update.',
);

export type CreateSkillInput = z.infer<typeof createSkillSchema>;
export type UpdateSkillInput = z.infer<typeof updateSkillSchema>;
