import mongoose from 'mongoose';
import type { Response } from 'express';

import type { AuthenticatedRequest } from '../../../middleware/auth.middleware.js';
import { UserRole } from '../../users/models/user.model.js';

import { listAuditLogsSchema } from '../validators/audit.validator.js';

import {
  getAuditLogById,
  listAuditLogs,
} from '../services/audit-query.service.js';

export const listAuditLogsController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    if (
      req.user.role === UserRole.ADMIN &&
      req.query.actorId !== undefined
    ) {
      res.status(403).json({
        success: false,
        message: 'Administrators cannot filter audit records by actor.',
      });
      return;
    }

    const validation = listAuditLogsSchema.safeParse(req.query);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid audit query parameters.',
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const result = await listAuditLogs(validation.data, {
      id: req.user.id,
      role: req.user.role as UserRole,
    });

    res.status(200).json({
      success: true,
      message: 'Audit records retrieved successfully.',
      data: result.auditLogs,
      pagination: result.pagination,
    });
  } catch (error: unknown) {
    console.error('List audit records controller error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve audit records.',
    });
  }
};

export const getAuditLogController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const auditId = req.params.auditId;

    if (
      typeof auditId !== 'string' ||
      !mongoose.isValidObjectId(auditId)
    ) {
      res.status(400).json({
        success: false,
        message: 'Invalid audit record ID.',
      });
      return;
    }

    const auditLog = await getAuditLogById(auditId, {
      id: req.user.id,
      role: req.user.role as UserRole,
    });

    if (!auditLog) {
      res.status(404).json({
        success: false,
        message: 'Audit record not found.',
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Audit record retrieved successfully.',
      data: auditLog,
    });
  } catch (error: unknown) {
    console.error('Get audit record controller error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve audit record.',
    });
  }
};
