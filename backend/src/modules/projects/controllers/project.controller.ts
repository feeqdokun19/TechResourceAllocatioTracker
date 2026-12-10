import mongoose from 'mongoose';

import {
  grantProjectPermission,
  revokeProjectPermission,
} from '../services/project-permission.service.js';

import { ProjectPermission } from '../models/project-permission.model.js';

import {
  grantProjectPermissionSchema,
  revokeProjectPermissionSchema,
} from '../validators/project-permission.validator.js';


import type { Response } from 'express';

import type {
  AuthenticatedRequest,
} from '../../../middleware/auth.middleware.js';

import {
  addProjectMemberSchema,
  createProjectSchema,
  updateProjectSchema,
} from '../validators/project.validator.js';

import {
  addProjectMember,
  createProject,
  getProjectForUser,
  getProjectsForUser,
  removeProjectMember,
  updateProject,
} from '../services/project.service.js';

import {
  UserRole,
} from '../../users/models/user.model.js';

export const createProjectController = async (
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

  const validationResult = createProjectSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Project validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const project = await createProject(
      validationResult.data,
      req.user.id,
      req.user.role as UserRole,
    );

    res.status(201).json({
      success: true,
      message: 'Project created successfully.',
      data: {
        project,
      },
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      const statusMap: Record<string, number> = {
        'Only SUPER_ADMIN and ADMIN can create projects.': 403,
        'Invalid project creator ID.': 400,
        'Department does not exist or is inactive.': 400,
        'Project owner must be an active Resource Manager.': 400,
        'Central Resource Managers must not belong to a department.': 400,
        'Departmental Resource Managers can only own projects within their assigned department.': 403,
        'Project owner has an invalid Resource Manager scope.': 400,
        'Project creation failed.': 500,
      };

      if (
        error.message ===
        'A project with this code already exists.'
      ) {
        res.status(409).json({
          success: false,
          message: error.message,
        });
        return;
      }

      const statusCode = statusMap[error.message];

      if (statusCode) {
        res.status(statusCode).json({
          success: false,
          message: error.message,
        });
        return;
      }
    }

    console.error('Project creation failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while creating the project.',
    });
  }
};

export const getProjectsController = async (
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

  try {
    const projects = await getProjectsForUser({
      id: req.user.id,
      role: req.user.role as UserRole,
      departmentId: req.user.departmentId,
      managerScope: req.user.managerScope,
    });

    res.status(200).json({
      success: true,
      message: 'Projects retrieved successfully.',
      data: {
        count: projects.length,
        projects,
      },
    });
  } catch (error: unknown) {
    console.error('Project retrieval failed:', error);

    if (
      error instanceof Error &&
      error.message === 'Invalid user ID.'
    ) {
      res.status(400).json({
        success: false,
        message: error.message,
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while retrieving projects.',
    });
  }
};


export const getProjectController = async (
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

  const projectId = req.params.projectId;

  if (
    typeof projectId !== 'string' ||
    !mongoose.isValidObjectId(projectId)
  ) {
    res.status(400).json({
      success: false,
      message: 'A valid project ID is required.',
    });
    return;
  }

  try {
    const project = await getProjectForUser(
      projectId,
      req.user.id,
    );

    res.status(200).json({
      success: true,
      message: 'Project retrieved successfully.',
      data: {
        project,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '';

    const statusMap: Record<string, number> = {
      'Invalid project ID.': 400,
      'Invalid user ID.': 400,
      'Project not found.': 404,
      'User not found.': 404,
      'User account or employment is not active.': 403,
    };

    const statusCode = statusMap[message];

    if (statusCode) {
      res.status(statusCode).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Project retrieval failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while retrieving the project.',
    });
  }
};



export const grantProjectPermissionController = async (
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

  const projectId = req.params.projectId;

if (
  typeof projectId !== 'string' ||
  !mongoose.isValidObjectId(projectId)
) {
  res.status(400).json({
    success: false,
    message: 'A valid project ID is required.',
  });
  return;
}

const validationResult = grantProjectPermissionSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Project permission validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const permission = await grantProjectPermission(
      {
        projectId,
        userId: validationResult.data.userId,
        permission: validationResult.data.permission as ProjectPermission,
        actorId: req.user.id,
        actorRole: req.user.role,
      },
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    );

    res.status(201).json({
      success: true,
      message: 'Project permission granted successfully.',
      data: { permission },
    });
  } catch (error: unknown) {
    const message = error instanceof Error
      ? error.message
      : '';

    const statusMap: Record<string, number> = {
      'Only SUPER_ADMIN and ADMIN can manage project permissions.': 403,
      'One or more supplied IDs are invalid.': 400,
      'Project not found.': 404,
      'Permission recipient not found.': 404,
      'Permission recipient must have an active account and active employment.': 400,
      'This permission is not allowed for the recipient role.': 403,
      'This project permission is already active for the user.': 409,
    };

    const statusCode = statusMap[message];

    if (statusCode) {
      res.status(statusCode).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Project permission grant failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while granting project permission.',
    });
  }
};


export const revokeProjectPermissionController = async (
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

  const projectId = req.params.projectId;
  const userId = req.params.userId;
  const permissionValue = req.params.permission;

  if (
    typeof projectId !== 'string' ||
    typeof userId !== 'string' ||
    !mongoose.isValidObjectId(projectId) ||
    !mongoose.isValidObjectId(userId)
  ) {
    res.status(400).json({
      success: false,
      message: 'Valid project and user IDs are required.',
    });
    return;
  }

  const validationResult = revokeProjectPermissionSchema.safeParse({
    permission: permissionValue,
    revocationReason: req.body?.revocationReason,
  });

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Project permission revocation validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const permission = await revokeProjectPermission(
      {
        projectId,
        userId,
        permission: validationResult.data.permission as ProjectPermission,
        actorId: req.user.id,
        actorRole: req.user.role,
        revocationReason: validationResult.data.revocationReason,
      },
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
    );

    res.status(200).json({
      success: true,
      message: 'Project permission revoked successfully.',
      data: { permission },
    });
  } catch (error: unknown) {
    const message = error instanceof Error
      ? error.message
      : '';

    const statusMap: Record<string, number> = {
      'Only SUPER_ADMIN and ADMIN can manage project permissions.': 403,
      'One or more supplied IDs are invalid.': 400,
      'Project not found.': 404,
      'No active matching project permission was found.': 404,
      'Revocation reason cannot exceed 500 characters.': 400,
    };

    const statusCode = statusMap[message];

    if (statusCode) {
      res.status(statusCode).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Project permission revocation failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while revoking project permission.',
    });
  }
};


export const updateProjectController = async (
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

  const projectId = req.params.projectId;

  if (
    typeof projectId !== 'string' ||
    !mongoose.isValidObjectId(projectId)
  ) {
    res.status(400).json({
      success: false,
      message: 'A valid project ID is required.',
    });
    return;
  }

  const validationResult = updateProjectSchema.safeParse(
    req.body,
  );

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Project update validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const project = await updateProject(
      projectId,
      validationResult.data,
      req.user.id,
      req.user.role as UserRole,
      req.ip,
      req.get('user-agent'),
    );

    res.status(200).json({
      success: true,
      message: 'Project updated successfully.',
      data: { project },
    });
  } catch (error: unknown) {
    const message = error instanceof Error
      ? error.message
      : '';

    const statusMap: Record<string, number> = {
      'Invalid project ID.': 400,
      'Invalid user ID.': 400,
      'You are not authorised to update this project.': 403,
      'You do not have permission to update this project.': 403,
      'Project not found.': 404,
      'Project update failed.': 500,
      'Target end date cannot be earlier than start date.': 400,
    };

    const statusCode = statusMap[message];

    if (statusCode) {
      res.status(statusCode).json({
        success: false,
        message,
      });
      return;
    }

    console.error('Project update failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while updating the project.',
    });
  }
};


export const addProjectMemberController = async (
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

  const projectIdParam = req.params.projectId;
  const projectId = Array.isArray(projectIdParam)
    ? projectIdParam[0]
    : projectIdParam;

  if (
    !projectId ||
    !mongoose.Types.ObjectId.isValid(projectId)
  ) {
    res.status(400).json({
      success: false,
      message: 'Invalid project ID.',
    });
    return;
  }

  const validation = addProjectMemberSchema.safeParse(
    req.body,
  );

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: 'Validation failed.',
      errors: validation.error.flatten(),
    });
    return;
  }

  try {
    const project = await addProjectMember(
      projectId,
      validation.data,
      req.user.id,
      req.user.role,
      req.ip,
      req.get('user-agent'),
    );

    res.status(201).json({
      success: true,
      message: 'Developer added to project successfully.',
      data: project,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Project member addition failed.';

    const statusMap: Record<string, number> = {
      'Invalid project ID.': 400,
      'One or more supplied IDs are invalid.': 400,
      'You are not authorised to manage project members.': 403,
      'You do not have permission to manage project members.': 403,
      'Project not found.': 404,
      'Only DEVELOPER accounts can be added to project members.': 400,
      'Developer must have an active account and active employment.': 400,
      'This developer is already a member of the project.': 409,
    };

    res.status(statusMap[message] ?? 500).json({
      success: false,
      message:
        statusMap[message] !== undefined
          ? message
          : 'Project member addition failed.',
    });
  }
};


export const removeProjectMemberController = async (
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

  const projectIdParam = req.params.projectId;
  const userIdParam = req.params.userId;

  const projectId = Array.isArray(projectIdParam)
    ? projectIdParam[0]
    : projectIdParam;

  const userId = Array.isArray(userIdParam)
    ? userIdParam[0]
    : userIdParam;

  if (
    !projectId ||
    !userId ||
    !mongoose.Types.ObjectId.isValid(projectId) ||
    !mongoose.Types.ObjectId.isValid(userId)
  ) {
    res.status(400).json({
      success: false,
      message: 'One or more supplied IDs are invalid.',
    });
    return;
  }

  try {
    const project = await removeProjectMember(
      projectId,
      userId,
      req.user.id,
      req.user.role,
      req.ip,
      req.get('user-agent'),
    );

    res.status(200).json({
      success: true,
      message: 'Developer removed from project successfully.',
      data: project,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Project member removal failed.';

    const statusMap: Record<string, number> = {
      'Invalid project ID.': 400,
      'One or more supplied IDs are invalid.': 400,
      'You are not authorised to manage project members.': 403,
      'You do not have permission to manage project members.': 403,
      'Project not found.': 404,
      'This developer is not a member of the project.': 404,
      'Only DEVELOPER accounts can be removed from project membership.': 400,
    };

    res.status(statusMap[message] ?? 500).json({
      success: false,
      message:
        statusMap[message] !== undefined
          ? message
          : 'Project member removal failed.',
    });
  }
};