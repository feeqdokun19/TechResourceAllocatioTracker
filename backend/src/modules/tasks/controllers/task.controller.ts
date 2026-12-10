
import type { Response } from 'express';

import type {
  AuthenticatedRequest,
} from '../../../middleware/auth.middleware.js';

import {
  objectIdSchema,
  createTaskSchema,
  assignDeveloperToTaskSchema,
  unassignDeveloperFromTaskSchema,
  updateTaskAssignmentStatusSchema,
  submitTaskAssignmentSchema,
  taskListQuerySchema,
} from '../validators/task.validator.js';

import {
  createTask,
  assignDeveloperToTask,
  unassignDeveloperFromTask,
  updateTaskAssignmentStatus,
  submitTaskAssignment,
} from '../services/task.service.js';

import {
  getTasksForUser,
  getTaskDetailsForUser,
} from '../services/task-read.service.js';


const handleTaskError = (
  res: Response,
  error: unknown,
  operation: string,
): void => {
  const message = error instanceof Error
    ? error.message
    : '';

  let statusCode = 500;

  // Invalid request data.
  if (
    message.startsWith('Invalid ') ||
    message.includes('is required') ||
    message.includes('must not exceed') ||
    message.includes('valid HTTP or HTTPS') ||
    message.includes('At least one evidence link')
  ) {
    statusCode = 400;
  }

  // Missing resources.
  else if (
    message.includes('not found') ||
    message.includes('does not exist')
  ) {
    statusCode = 404;
  }

  // Authorization and access restrictions.
  else if (
    message.includes('not authorized') ||
    message.includes('not permitted') ||
    message.includes('not the project owner') ||
    message.includes('requires active VIEW_PROJECT') ||
    message.includes('Only active users') ||
    message.includes('Only users with active accounts') ||
    message.includes('Only active developers') ||
    message.includes('can only update their own') ||
    message.includes('can only submit their own') ||
    message.includes('must be a member of the project') ||
    message.includes('Resource Managers can only') ||
    message.includes('Only users with the DEVELOPER role')
  ) {
    statusCode = 403;
  }

  // Conflicts with existing resource state or lifecycle.
  else if (
    message.includes('already been') ||
    message.includes('already exists') ||
    message.includes('already has') ||
    message.includes('no longer active') ||
    message.includes('Cannot change assignment status') ||
    message.includes('can only be assigned to tasks with TODO status') ||
    message.includes('Only tasks with IN_PROGRESS status') ||
    message.includes('Developers can only be assigned') ||
    message.includes('Developers can only submit') ||
    message.includes('Tasks can only be created in') ||
    message.includes('Developers can only be assigned in') ||
    message.includes('developer must have an active account') ||
    message.includes('Only assignments with IN_PROGRESS status') ||
    message.includes('Invalid assignment status transition')
  ) {
    statusCode = 409;
  }

  if (statusCode >= 500) {
    console.error(`${operation} failed:`, error);
  }

  res.status(statusCode).json({
    success: false,
    message: statusCode >= 500
      ? `An unexpected error occurred while ${operation}.`
      : message || `Unable to ${operation}.`,
  });
};


export const createTaskController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: 'Authentication is required.',
    });
    return;
  }

  const validationResult = createTaskSchema.safeParse(req.body);

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Task validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const task = await createTask(
      validationResult.data,
      req.user.id,
    );

    res.status(201).json({
      success: true,
      message: 'Task created successfully.',
      data: { task },
    });
  } catch (error: unknown) {
    handleTaskError(res, error, 'creating the task');
  }
};

export const assignDeveloperToTaskController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: 'Authentication is required.',
    });
    return;
  }

  const taskIdResult = objectIdSchema.safeParse(req.params.taskId);

  if (!taskIdResult.success) {
    res.status(400).json({
      success: false,
      message: 'A valid task ID is required.',
    });
    return;
  }

  const validationResult = assignDeveloperToTaskSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Task assignment validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const assignment = await assignDeveloperToTask(
      {
        ...validationResult.data,
        taskId: taskIdResult.data,
      },
      req.user.id,
    );

    res.status(201).json({
      success: true,
      message: 'Developer assigned successfully.',
      data: { assignment },
    });
  } catch (error: unknown) {
    handleTaskError(res, error, 'assigning the developer');
  }
};

export const unassignDeveloperFromTaskController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: 'Authentication is required.',
    });
    return;
  }

  const assignmentIdResult = objectIdSchema.safeParse(
    req.params.assignmentId,
  );

  if (!assignmentIdResult.success) {
    res.status(400).json({
      success: false,
      message: 'A valid task assignment ID is required.',
    });
    return;
  }

  const validationResult = unassignDeveloperFromTaskSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Task unassignment validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const assignment = await unassignDeveloperFromTask(
      {
        ...validationResult.data,
        assignmentId: assignmentIdResult.data,
      },
      req.user.id,
    );

    res.status(200).json({
      success: true,
      message: 'Developer unassigned successfully.',
      data: { assignment },
    });
  } catch (error: unknown) {
    handleTaskError(res, error, 'unassigning the developer');
  }
};


export const updateTaskAssignmentStatusController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: 'Authentication is required.',
    });
    return;
  }

  const assignmentIdResult = objectIdSchema.safeParse(
    req.params.assignmentId,
  );

  if (!assignmentIdResult.success) {
    res.status(400).json({
      success: false,
      message: 'A valid task assignment ID is required.',
    });
    return;
  }

  const validationResult = updateTaskAssignmentStatusSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Task assignment status validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const assignment = await updateTaskAssignmentStatus(
      {
        ...validationResult.data,
        assignmentId: assignmentIdResult.data,
      },
      req.user.id,
    );

    res.status(200).json({
      success: true,
      message: 'Task assignment status updated successfully.',
      data: { assignment },
    });
  } catch (error: unknown) {
    handleTaskError(
      res,
      error,
      'updating the task assignment status',
    );
  }
};

export const submitTaskAssignmentController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: 'Authentication is required.',
    });
    return;
  }

  const assignmentIdResult = objectIdSchema.safeParse(
    req.params.assignmentId,
  );

  if (!assignmentIdResult.success) {
    res.status(400).json({
      success: false,
      message: 'A valid task assignment ID is required.',
    });
    return;
  }

  const validationResult = submitTaskAssignmentSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Task submission validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const submission = await submitTaskAssignment(
      {
        ...validationResult.data,
        assignmentId: assignmentIdResult.data,
      },
      req.user.id,
    );

    res.status(201).json({
      success: true,
      message: 'Task submitted successfully.',
      data: { submission },
    });
  } catch (error: unknown) {
    handleTaskError(res, error, 'submitting the task');
  }
};

export const getTasksController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: 'Authentication is required.',
    });
    return;
  }

  const validationResult = taskListQuerySchema.safeParse(req.query);

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Task list filters are invalid.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const result = await getTasksForUser(
      {
        id: req.user.id,
        role: req.user.role,
        departmentId: req.user.departmentId,
        managerScope: req.user.managerScope,
      },
      validationResult.data,
    );

    res.status(200).json({
      success: true,
      message: 'Tasks retrieved successfully.',
      data: result,
    });
  } catch (error: unknown) {
    handleTaskError(res, error, 'retrieving tasks');
  }
};

export const getTaskDetailsController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({
      success: false,
      message: 'Authentication is required.',
    });
    return;
  }

  const taskIdResult = objectIdSchema.safeParse(req.params.taskId);

  if (!taskIdResult.success) {
    res.status(400).json({
      success: false,
      message: 'A valid task ID is required.',
    });
    return;
  }

  try {
    const task = await getTaskDetailsForUser(
      taskIdResult.data,
      req.user.id,
    );

    res.status(200).json({
      success: true,
      message: 'Task details retrieved successfully.',
      data: { task },
    });
  } catch (error: unknown) {
    handleTaskError(res, error, 'retrieving task details');
  }
};
