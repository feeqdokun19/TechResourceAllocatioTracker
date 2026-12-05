import type { Response } from 'express';

import type {
  AuthenticatedRequest,
} from '../../../middleware/auth.middleware.js';

import {
  resourceAllocationIdSchema,
  createResourceAllocationSchema,
  updateResourceAllocationSchema,
  releaseResourceAllocationSchema,
  completeResourceAllocationSchema,
} from '../validators/resource-allocation.validator.js';

import {
  createResourceAllocation,
  updateResourceAllocation,
  releaseResourceAllocation,
  completeResourceAllocation,
} from '../services/resource-allocation.service.js';

const handleResourceAllocationError = (
  res: Response,
  error: unknown,
  operation: string,
): void => {
  const message = error instanceof Error
    ? error.message
    : '';

  let statusCode = 500;

  if (
    message.includes('supplied IDs are invalid') ||
    message.includes('Allocated hours must') ||
    message.includes('valid allocation date range') ||
    message.includes('allocation field must be provided') ||
    message.includes('release reason is required') ||
    message.includes('valid employee and allocation period') ||
    message.includes('Allocated hours must be greater than zero')
  ) {
    statusCode = 400;
  } else if (message.includes('not found')) {
    statusCode = 404;
  } else if (
    message.includes('must have an active account and active employment') ||
    message.includes('must not belong to a department') ||
    message.includes('DEPARTMENTAL RESOURCE_MANAGER must belong to a department') ||
    message.includes('can only manage allocations within their department') ||
    message.includes('must have a valid manager scope') ||
    message.includes('not authorised')
  ) {
    statusCode = 403;
  } else if (
    message.includes('Only ACTIVE resource allocations') ||
    message.includes('Resources can only be allocated') ||
    message.includes('Allocation dates must fall within') ||
    message.includes('department must be active') ||
    message.includes('only available to active DEVELOPER') ||
    message.includes('Employee must belong to an active department') ||
    message.includes('Employee must belong to a department') ||
    message.includes('Employee must be an existing member') ||
    message.includes('Employee must remain a member') ||
    message.includes('Allocation exceeds employee capacity') ||
    message.includes('Unable to secure employee allocation record') ||
    message.includes('Employee weekly capacity is invalid')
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
      : message,
  });
};

const getRequestContext = (req: AuthenticatedRequest) => ({
  ipAddress: req.ip,
  userAgent: req.get('user-agent'),
});

export const createResourceAllocationController = async (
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

  const validationResult = createResourceAllocationSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Resource allocation validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const allocation = await createResourceAllocation(
      {
        ...validationResult.data,
        actorId: req.user.id,
      },
      getRequestContext(req),
    );

    res.status(201).json({
      success: true,
      message: 'Resource allocation created successfully.',
      data: { allocation },
    });
  } catch (error: unknown) {
    handleResourceAllocationError(
      res,
      error,
      'creating the resource allocation',
    );
  }
};

export const updateResourceAllocationController = async (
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

  const allocationIdResult = resourceAllocationIdSchema.safeParse(
    req.params.allocationId,
  );

  if (!allocationIdResult.success) {
    res.status(400).json({
      success: false,
      message: 'A valid resource allocation ID is required.',
    });
    return;
  }

  const validationResult = updateResourceAllocationSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Resource allocation adjustment validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const allocation = await updateResourceAllocation(
      {
        ...validationResult.data,
        allocationId: allocationIdResult.data,
        actorId: req.user.id,
      },
      getRequestContext(req),
    );

    res.status(200).json({
      success: true,
      message: 'Resource allocation updated successfully.',
      data: { allocation },
    });
  } catch (error: unknown) {
    handleResourceAllocationError(
      res,
      error,
      'updating the resource allocation',
    );
  }
};

export const releaseResourceAllocationController = async (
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

  const allocationIdResult = resourceAllocationIdSchema.safeParse(
    req.params.allocationId,
  );

  if (!allocationIdResult.success) {
    res.status(400).json({
      success: false,
      message: 'A valid resource allocation ID is required.',
    });
    return;
  }

  const validationResult = releaseResourceAllocationSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Resource allocation release validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const allocation = await releaseResourceAllocation(
      {
        ...validationResult.data,
        allocationId: allocationIdResult.data,
        actorId: req.user.id,
      },
      getRequestContext(req),
    );

    res.status(200).json({
      success: true,
      message: 'Resource allocation released successfully.',
      data: { allocation },
    });
  } catch (error: unknown) {
    handleResourceAllocationError(
      res,
      error,
      'releasing the resource allocation',
    );
  }
};

export const completeResourceAllocationController = async (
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

  const allocationIdResult = resourceAllocationIdSchema.safeParse(
    req.params.allocationId,
  );

  if (!allocationIdResult.success) {
    res.status(400).json({
      success: false,
      message: 'A valid resource allocation ID is required.',
    });
    return;
  }

  const validationResult = completeResourceAllocationSchema.safeParse(
    req.body ?? {},
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Resource allocation completion validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const allocation = await completeResourceAllocation(
      {
        allocationId: allocationIdResult.data,
        actorId: req.user.id,
      },
      getRequestContext(req),
    );

    res.status(200).json({
      success: true,
      message: 'Resource allocation completed successfully.',
      data: { allocation },
    });
  } catch (error: unknown) {
    handleResourceAllocationError(
      res,
      error,
      'completing the resource allocation',
    );
  }
};
