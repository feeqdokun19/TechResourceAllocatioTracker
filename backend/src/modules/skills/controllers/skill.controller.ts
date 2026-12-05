import type { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/auth.middleware.js";

import { SkillAuthorizationError } from "../policies/skill.policy.js";

import {
  createSkillSchema,
  updateSkillSchema,
} from "../validators/skill.validator.js";

import {
  createSkill,
  getSkillById,
  listSkills,
  updateSkill,
} from "../services/skill.service.js";

import { SkillCategory, SkillStatus } from "../models/skill.model.js";

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "An unexpected error occurred";

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 11000;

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

const getRequestContext = (req: AuthenticatedRequest) => ({
  ipAddress: req.ip,
  userAgent: req.get("user-agent") ?? undefined,
});

const handleSkillError = (
  error: unknown,
  res: Response,
  operation: string,
): void => {
  const message = getErrorMessage(error);

  if (error instanceof SkillAuthorizationError) {
    res.status(403).json({
      success: false,
      message,
    });
    return;
  }

  if (message === "Invalid skill ID" || message === "Invalid actor ID") {
    res.status(400).json({
      success: false,
      message,
    });
    return;
  }

  if (message === "Skill not found") {
    res.status(404).json({
      success: false,
      message,
    });
    return;
  }

  if (
    message === "A skill with this name already exists" ||
    isDuplicateKeyError(error)
  ) {
    res.status(409).json({
      success: false,
      message: "A skill with this name already exists",
    });
    return;
  }

  console.error(`${operation} controller error:`, error);

  res.status(500).json({
    success: false,
    message: `Unable to ${operation.toLowerCase()}`,
  });
};

export const createSkillController = async (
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

    const validation = createSkillSchema.safeParse(req.body);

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

    const skill = await createSkill(
      actor,
      validation.data,
      getRequestContext(req),
    );

    res.status(201).json({
      success: true,
      message: "Skill created successfully.",
      data: skill,
    });
  } catch (error: unknown) {
    handleSkillError(error, res, "Create skill");
  }
};

export const listSkillsController = async (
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

    const category =
      typeof req.query.category === "string" ? req.query.category : undefined;

    if (
      category &&
      !Object.values(SkillCategory).includes(category as SkillCategory)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid skill category.",
      });
      return;
    }

    const search =
      typeof req.query.search === "string" ? req.query.search : undefined;

    const requestedStatus =
      typeof req.query.status === "string" ? req.query.status : undefined;

    let status: SkillStatus | undefined;

    if (requestedStatus) {
      if (
        !Object.values(SkillStatus).includes(requestedStatus as SkillStatus)
      ) {
        res.status(400).json({
          success: false,
          message: "Invalid skill status.",
        });
        return;
      }

      status = requestedStatus as SkillStatus;
    }

    const skills = await listSkills(
      {
        category,
        search,
        status,
      },
      actor,
    );

    res.status(200).json({
      success: true,
      message: "Skills retrieved successfully.",
      data: skills,
    });
  } catch (error: unknown) {
    handleSkillError(error, res, "Retrieve skills");
  }
};

export const getSkillController = async (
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

    const skillId = req.params.skillId;

    if (typeof skillId !== "string") {
      res.status(400).json({
        success: false,
        message: "Invalid skill ID.",
      });
      return;
    }

    const skill = await getSkillById(skillId, actor);

    res.status(200).json({
      success: true,
      message: "Skill retrieved successfully.",
      data: skill,
    });
  } catch (error: unknown) {
    handleSkillError(error, res, "Retrieve skill");
  }
};

export const updateSkillController = async (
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

    const skillId = req.params.skillId;

    if (typeof skillId !== "string") {
      res.status(400).json({
        success: false,
        message: "Invalid skill ID.",
      });
      return;
    }

    const validation = updateSkillSchema.safeParse(req.body);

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

    const skill = await updateSkill(
      actor,
      skillId,
      validation.data,
      getRequestContext(req),
    );

    res.status(200).json({
      success: true,
      message: "Skill updated successfully.",
      data: skill,
    });
  } catch (error: unknown) {
    handleSkillError(error, res, "Update skill");
  }
};
