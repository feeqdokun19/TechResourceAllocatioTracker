import { z } from "zod";

const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Must be a valid MongoDB ID.");

const isValidCalendarDate = (value: string): boolean => {
  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
};

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format.")
  .refine(isValidCalendarDate, "Must be a valid calendar date.");

export const employeeUtilisationReportSchema = z
  .object({
    startDate: dateOnlySchema,

    endDate: dateOnlySchema,

    departmentId: objectIdSchema.optional(),

    search: z.string().trim().min(1).max(100).optional(),

    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()
  .refine(({ startDate, endDate }) => startDate <= endDate, {
    message: "End date must be on or after start date.",
    path: ["endDate"],
  });

export type EmployeeUtilisationReportInput = z.infer<
  typeof employeeUtilisationReportSchema
>;

export const departmentUtilisationReportSchema = z
  .object({
    startDate: dateOnlySchema,

    endDate: dateOnlySchema,

    departmentId: objectIdSchema.optional(),
  })
  .strict()
  .refine(({ startDate, endDate }) => startDate <= endDate, {
    message: "End date must be on or after start date.",
    path: ["endDate"],
  });

export type DepartmentUtilisationReportInput = z.infer<
  typeof departmentUtilisationReportSchema
>;

export const projectResourceReportSchema = z
  .object({
    projectId: objectIdSchema,

    startDate: dateOnlySchema,

    endDate: dateOnlySchema,
  })
  .strict()
  .refine(({ startDate, endDate }) => startDate <= endDate, {
    message: "End date must be on or after start date.",
    path: ["endDate"],
  });

export type ProjectResourceReportInput = z.infer<
  typeof projectResourceReportSchema
>;

export const projectTaskBottleneckReportSchema = z
  .object({
    projectId: objectIdSchema,

    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type ProjectTaskBottleneckReportInput = z.infer<
  typeof projectTaskBottleneckReportSchema
>;

export const projectTaskSummaryReportSchema = z
  .object({
    projectId: objectIdSchema,
  })
  .strict();

export type ProjectTaskSummaryReportInput = z.infer<
  typeof projectTaskSummaryReportSchema
>;
