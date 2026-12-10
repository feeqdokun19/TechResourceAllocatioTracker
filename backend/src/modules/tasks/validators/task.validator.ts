
import { z } from 'zod';

import { TaskPriority, TaskStatus } from '../models/task.model.js';
import {
  TaskAssignmentStatus,
} from '../models/task-assignment.model.js';

export const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'A valid ID is required');

const estimatedHoursSchema = z
  .number()
  .min(0, 'Estimated hours cannot be negative')
  .max(10000, 'Estimated hours cannot exceed 10000')
  .nullable()
  .optional();

const taskPriorityValues = [
  TaskPriority.LOW,
  TaskPriority.MEDIUM,
  TaskPriority.HIGH,
  TaskPriority.CRITICAL,
] as const;

const assignmentStatusValues = [
  TaskAssignmentStatus.IN_PROGRESS,
  TaskAssignmentStatus.BLOCKED,
] as const;

export const createTaskSchema = z
  .object({
    projectId: objectIdSchema,

    parentTaskId: objectIdSchema
      .nullable()
      .optional(),

    title: z
      .string()
      .trim()
      .min(3, 'Task title must contain at least 3 characters')
      .max(150, 'Task title cannot exceed 150 characters'),

    description: z
      .string()
      .trim()
      .max(2000, 'Task description cannot exceed 2000 characters')
      .optional(),

    priority: z
      .enum(taskPriorityValues)
      .optional(),

    estimatedHours: estimatedHoursSchema,

    dueDate: z
      .coerce
      .date()
      .nullable()
      .optional(),
  })
  .strict();

export type CreateTaskRequest = z.infer<
  typeof createTaskSchema
>;

export const assignDeveloperToTaskSchema = z
  .object({
    developerId: objectIdSchema,

    estimatedHours: estimatedHoursSchema,
  })
  .strict();

export type AssignDeveloperToTaskRequest = z.infer<
  typeof assignDeveloperToTaskSchema
>;

export const unassignDeveloperFromTaskSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1, 'Unassignment reason is required')
      .max(500, 'Unassignment reason cannot exceed 500 characters'),
  })
  .strict();

export type UnassignDeveloperFromTaskRequest = z.infer<
  typeof unassignDeveloperFromTaskSchema
>;

export const updateTaskAssignmentStatusSchema = z
  .object({
    status: z.enum(assignmentStatusValues),

    reason: z
      .string()
      .trim()
      .max(500, 'Reason cannot exceed 500 characters')
      .optional(),
  })
  .strict();

export type UpdateTaskAssignmentStatusRequest = z.infer<
  typeof updateTaskAssignmentStatusSchema
>;

export const submitTaskAssignmentSchema = z
  .object({
    completionNote: z
      .string()
      .trim()
      .min(1, 'Completion note is required')
      .max(5000, 'Completion note cannot exceed 5000 characters'),

    evidenceLinks: z
      .array(
        z
          .string()
          .url('Each evidence link must be a valid URL')
          .refine(
            (value) =>
              value.startsWith('https://') ||
              value.startsWith('http://'),
            'Evidence links must use HTTP or HTTPS',
          ),
      )
      .min(1, 'At least one evidence link is required'),
  })
  .strict();
export type SubmitTaskAssignmentRequest = z.infer<
  typeof submitTaskAssignmentSchema
>;


const taskStatusValues = [
  TaskStatus.TODO,
  TaskStatus.IN_PROGRESS,
  TaskStatus.BLOCKED,
  TaskStatus.AWAITING_APPROVAL,
  TaskStatus.DONE,
] as const;

export const taskListQuerySchema = z
  .object({
    projectId: objectIdSchema.optional(),

    page: z.coerce
      .number()
      .int()
      .min(1)
      .default(1),

    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20),

    search: z.string()
      .trim()
      .max(100, 'Search cannot exceed 100 characters')
      .optional(),

    status: z.enum(taskStatusValues).optional(),

    priority: z.enum(taskPriorityValues).optional(),
  })
  .strict();

export type TaskListQuery = z.infer<typeof taskListQuerySchema>;
