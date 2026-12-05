import type { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/auth.middleware.js";

import { ReportAuthorizationError } from "../policies/report-access.policy.js";

import {
  departmentUtilisationReportSchema,
  employeeUtilisationReportSchema,
} from "../validators/report.validator.js";

import { listDepartmentUtilisationReport } from "../services/department-utilisation-report.service.js";
import { listEmployeeUtilisationReport } from "../services/utilisation-report.service.js";

export const listEmployeeUtilisationReportController = async (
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

    const validation = employeeUtilisationReportSchema.safeParse(req.query);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid employee utilisation report query parameters.",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const report = await listEmployeeUtilisationReport(validation.data, {
      id: authenticatedUser.id,
      role: authenticatedUser.role,
      departmentId: authenticatedUser.departmentId,
      managerScope: authenticatedUser.managerScope,
    });

    res.status(200).json({
      success: true,
      message: "Employee utilisation report retrieved successfully.",
      data: report,
    });
  } catch (error: unknown) {
    if (error instanceof ReportAuthorizationError) {
      res.status(403).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("List employee utilisation report controller error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to retrieve employee utilisation report.",
    });
  }
};

export const listDepartmentUtilisationReportController = async (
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

    const validation = departmentUtilisationReportSchema.safeParse(req.query);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid department utilisation report query parameters.",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const report = await listDepartmentUtilisationReport(validation.data, {
      id: authenticatedUser.id,
      role: authenticatedUser.role,
      departmentId: authenticatedUser.departmentId,
      managerScope: authenticatedUser.managerScope,
    });

    res.status(200).json({
      success: true,
      message: "Department utilisation report retrieved successfully.",
      data: report,
    });
  } catch (error: unknown) {
    if (error instanceof ReportAuthorizationError) {
      res.status(403).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error(
      "List department utilisation report controller error:",
      error,
    );

    res.status(500).json({
      success: false,
      message: "Unable to retrieve department utilisation report.",
    });
  }
};
