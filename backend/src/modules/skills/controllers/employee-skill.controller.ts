import type { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/auth.middleware.js";

import { SkillAuthorizationError } from "../policies/skill.policy.js";

import {
  createEmployeeSkillSchema,
  updateEmployeeSkillSchema,
  verifyEmployeeSkillSchema,
} from "../validators/employee-skill.validator.js";

import {
  addEmployeeSkill,
  listEmployeeSkills,
  updateEmployeeSkill,
  removeEmployeeSkill,
  verifyEmployeeSkill,
} from "../services/employee-skill.service.js";

const getActor = (req: AuthenticatedRequest) => {
  const user = req.user;

  if (!user) {
    return null;
  }

  return {
    id: user.id,
    role: user.role,
    departmentId: user.departmentId,
    managerScope: user.managerScope,
  };
};

const getRouteParam = (
  req: AuthenticatedRequest,
  name: string,
): string | null => {
  const value = req.params[name];

  return typeof value === "string" && value.length > 0 ? value : null;
};

const getRequestContext = (req: AuthenticatedRequest) => ({
  ipAddress: req.ip,
  userAgent: req.get("user-agent") ?? undefined,
});

const handleEmployeeSkillError = (
  error: unknown,
  res: Response,
  operation: string,
): void => {
  const message =
    error instanceof Error ? error.message : "An unexpected error occurred";

  if (error instanceof SkillAuthorizationError) {
    res.status(403).json({
      success: false,
      message,
    });
    return;
  }

  if (message.startsWith("Invalid ") && message.endsWith(" ID")) {
    res.status(400).json({
      success: false,
      message,
    });
    return;
  }

  if (
    message === "Employee skill not found" ||
    message === "Active catalogue skill not found" ||
    message === "Employee not found"
  ) {
    res.status(404).json({
      success: false,
      message,
    });
    return;
  }

  if (
    message.includes("already has this skill") ||
    message === "Skills can only be managed for active employees."
  ) {
    res.status(409).json({
      success: false,
      message,
    });
    return;
  }

  console.error(`${operation} controller error:`, error);

  res.status(500).json({
    success: false,
    message: `Unable to ${operation.toLowerCase()}.`,
  });
};

export const addEmployeeSkillController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const actor = getActor(req);

    if (!actor) {
      res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
      return;
    }

    const validation = createEmployeeSkillSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const employeeSkill = await addEmployeeSkill(
      actor,
      getRouteParam(req, "userId") ?? "",
      getRouteParam(req, "skillId") ?? "",
      validation.data,
      getRequestContext(req),
    );

    res.status(201).json({
      success: true,
      message: "Employee skill added successfully.",
      data: employeeSkill,
    });
  } catch (error: unknown) {
    handleEmployeeSkillError(error, res, "Add employee skill");
  }
};

export const listEmployeeSkillsController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const actor = getActor(req);

    if (!actor) {
      res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
      return;
    }

    const employeeSkills = await listEmployeeSkills(
      actor,
      getRouteParam(req, "userId") ?? "",
    );

    res.status(200).json({
      success: true,
      message: "Employee skills retrieved successfully.",
      data: employeeSkills,
    });
  } catch (error: unknown) {
    handleEmployeeSkillError(error, res, "Retrieve employee skills");
  }
};

export const updateEmployeeSkillController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const actor = getActor(req);

    if (!actor) {
      res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
      return;
    }

    const validation = updateEmployeeSkillSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const employeeSkill = await updateEmployeeSkill(
      actor,
      getRouteParam(req, "userId") ?? "",
      getRouteParam(req, "employeeSkillId") ?? "",
      validation.data,
      getRequestContext(req),
    );

    res.status(200).json({
      success: true,
      message: "Employee skill updated successfully.",
      data: employeeSkill,
    });
  } catch (error: unknown) {
    handleEmployeeSkillError(error, res, "Update employee skill");
  }
};

export const removeEmployeeSkillController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const actor = getActor(req);

    if (!actor) {
      res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
      return;
    }

    const employeeSkill = await removeEmployeeSkill(
      actor,
      getRouteParam(req, "userId") ?? "",
      getRouteParam(req, "employeeSkillId") ?? "",
      getRequestContext(req),
    );

    res.status(200).json({
      success: true,
      message: "Employee skill removed successfully.",
      data: employeeSkill,
    });
  } catch (error: unknown) {
    handleEmployeeSkillError(error, res, "Remove employee skill");
  }
};

export const verifyEmployeeSkillController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const actor = getActor(req);

    if (!actor) {
      res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
      return;
    }

    const validation = verifyEmployeeSkillSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const employeeSkill = await verifyEmployeeSkill(
      actor,
      getRouteParam(req, "userId") ?? "",
      getRouteParam(req, "employeeSkillId") ?? "",
      validation.data,
      getRequestContext(req),
    );

    res.status(200).json({
      success: true,
      message: "Employee skill verification recorded successfully.",
      data: employeeSkill,
    });
  } catch (error: unknown) {
    handleEmployeeSkillError(error, res, "Verify employee skill");
  }
};
