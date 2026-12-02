import { z } from 'zod';
const currentYear = new Date().getFullYear();

const educationSchema = z
  .object({
    institution: z.string().trim().min(2).max(150),
    qualification: z.string().trim().min(2).max(150),
    fieldOfStudy: z.string().trim().max(150).optional(),
    startYear: z.number().int().min(1900).max(currentYear + 10).optional(),
    endYear: z.number().int().min(1900).max(currentYear + 10).optional(),
  })
  .strict()
  .refine(
    (education) =>
      education.startYear === undefined ||
      education.endYear === undefined ||
      education.endYear >= education.startYear,
    {
      message: 'Education end year cannot be earlier than start year',
      path: ['endYear'],
    },
  );

const certificationSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    issuingOrganization: z.string().trim().min(2).max(150),
    issueDate: z.coerce.date().optional(),
    expiryDate: z.coerce.date().nullable().optional(),
    credentialId: z.string().trim().max(100).optional(),
  })
  .strict()
  .refine(
    (certification) =>
      !certification.issueDate ||
      !certification.expiryDate ||
      certification.expiryDate >= certification.issueDate,
    {
      message: 'Certification expiry date cannot be earlier than issue date',
      path: ['expiryDate'],
    },
  );

export const updateResourceProfileSchema = z
  .object({
    professionalSummary: z.string().trim().max(2000).optional(),
    yearsOfExperience: z.number().int().min(0).max(80).optional(),
    highestQualification: z.string().trim().max(150).optional(),
    education: z.array(educationSchema).max(30).optional(),
    certifications: z.array(certificationSchema).max(50).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one professional profile field must be provided',
  });

export type UpdateResourceProfileInput = z.infer<
  typeof updateResourceProfileSchema
>;
