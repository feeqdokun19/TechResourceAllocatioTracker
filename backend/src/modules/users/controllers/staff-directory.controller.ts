import type { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/auth.middleware.js";

import { StaffDirectoryAuthorizationError } from "../policies/staff-directory.policy.js";

import { listStaffDirectorySchema } from "../validators/staff-directory.validator.js";

import { listStaffDirectory } from "../services/staff-directory.service.js";

export const listStaffDirectoryController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const authenticatedUser = req.user;

    if (!authenticatedUser) {
      res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
      return;
    }

    const validation = listStaffDirectorySchema.safeParse(req.query);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid staff directory query parameters.",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const directory = await listStaffDirectory(validation.data, {
      id: authenticatedUser.id,
      role: authenticatedUser.role,
      departmentId: authenticatedUser.departmentId,
      managerScope: authenticatedUser.managerScope,
    });

    res.status(200).json({
      success: true,
      message: "Staff directory retrieved successfully.",
      data: directory,
    });
  } catch (error: unknown) {
    if (error instanceof StaffDirectoryAuthorizationError) {
      res.status(403).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("List staff directory controller error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to retrieve staff directory.",
    });
  }
};
