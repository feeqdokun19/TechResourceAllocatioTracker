import type { Response } from 'express';

import type {
  AuthenticatedRequest,
} from '../../../middleware/auth.middleware.js';

import {
  discoverResourcesSchema,
} from '../validators/resource-discovery.validator.js';

import {
  discoverResources,
} from '../services/resource-discovery.service.js';

export const discoverResourcesController = async (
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

  const validationResult = discoverResourcesSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Resource discovery validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const result = await discoverResources(
      req.user.id,
      validationResult.data,
    );

    res.status(200).json({
      success: true,
      message: 'Resource discovery completed successfully.',
      data: result,
    });
  } catch (error: unknown) {
    const message = error instanceof Error
      ? error.message
      : '';

    const statusMap: Record<string, number> = {
      'One or more supplied IDs are invalid.': 400,
      'A valid discovery date range is required.': 400,
      'Discovery manager not found.': 404,
      'Project not found.': 404,
      'Resources can only be discovered for PLANNING or ACTIVE projects.': 400,
      'Discovery dates must fall within the project date range.': 400,
      'Project department must be active.': 400,
      'One or more requested skills are missing or inactive.': 400,
      'Discovery manager must have an active account and active employment.': 403,
      'CENTRAL RESOURCE_MANAGER must not belong to a department.': 403,
      'DEPARTMENTAL RESOURCE_MANAGER must belong to a department.': 403,
      'DEPARTMENTAL RESOURCE_MANAGER can only manage allocations within their department.': 403,
      'RESOURCE_MANAGER must have a valid manager scope.': 403,
      'You are not authorised to manage resource allocations.': 403,
    };

    const statusCode = statusMap[message];

    if (statusCode) {
      res.status(statusCode).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Resource discovery failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred during resource discovery.',
    });
  }
};
