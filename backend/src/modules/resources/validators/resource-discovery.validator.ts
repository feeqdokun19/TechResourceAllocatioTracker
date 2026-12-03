import { z } from 'zod';

export enum ResourceMatchMode {
  ALL = 'ALL',
  ANY = 'ANY',
}

export const discoverResourcesSchema = z
  .object({
    projectId: z
      .string()
      .regex(
        /^[a-f\d]{24}$/i,
        'A valid project ID is required.',
      ),

    requiredSkills: z
      .array(
        z.string().regex(
          /^[a-f\d]{24}$/i,
          'Every required skill must have a valid ID.',
        ),
      )
      .min(1, 'At least one required skill is necessary.')
      .max(30, 'You cannot request more than 30 skills.')
      .refine(
        (skills) => new Set(skills).size === skills.length,
        'Duplicate required skills are not allowed.',
      ),

    matchMode: z
      .nativeEnum(ResourceMatchMode)
      .default(ResourceMatchMode.ALL),

    startDate: z.coerce.date(),

    endDate: z.coerce.date(),

    requestedHours: z
      .number()
      .positive('Requested hours must be greater than zero.')
      .max(168, 'Requested hours cannot exceed 168.'),
  })
  .strict()
  .refine(
    (data) => data.endDate >= data.startDate,
    {
      message: 'End date cannot be earlier than start date.',
      path: ['endDate'],
    },
  );

export type DiscoverResourcesInput = z.infer<
  typeof discoverResourcesSchema
>;
