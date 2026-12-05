import mongoose from "mongoose";

import Skill, { SkillStatus } from "../models/skill.model.js";

import User, {
  AccountStatus,
  EmploymentStatus,
} from "../../users/models/user.model.js";

import { ActivityAction } from "../../audit/models/activity-log.model.js";

import { createActivityLog } from "../../audit/services/activity-log.service.js";

import {
  authorizeSkillAction,
  SkillAuthorizationError,
} from "../policies/skill.policy.js";

import type { SkillActor } from "../policies/skill.policy.js";

import type {
  CreateSkillInput,
  UpdateSkillInput,
} from "../validators/skill.validator.js";

export interface SkillRequestContext {
  ipAddress?: string;
  userAgent?: string;
}

const getActor = async (actorId: string, session: mongoose.ClientSession) => {
  const actor = await User.findById(actorId)
    .select("role accountStatus employmentStatus departmentId managerScope")
    .session(session);

  if (!actor) {
    throw new Error("User not found");
  }

  if (
    actor.accountStatus !== AccountStatus.ACTIVE ||
    actor.employmentStatus !== EmploymentStatus.ACTIVE
  ) {
    throw new SkillAuthorizationError(
      "Your account and employment must be active.",
    );
  }

  return actor;
};

const validateActorId = (actor: SkillActor): mongoose.Types.ObjectId => {
  if (!mongoose.isValidObjectId(actor.id)) {
    throw new Error("Invalid actor ID");
  }

  return new mongoose.Types.ObjectId(actor.id);
};

const normalizeName = (name: string): string => name.trim().toLowerCase();

export const createSkill = async (
  actor: SkillActor,
  input: CreateSkillInput,
  context: SkillRequestContext = {},
) => {
  const actorId = validateActorId(actor);
  const session = await mongoose.startSession();

  let createdSkill: InstanceType<typeof Skill> | null = null;

  try {
    await session.withTransaction(async () => {
      const currentActor = await getActor(actor.id, session);

      authorizeSkillAction(
        {
          id: currentActor._id.toString(),
          role: currentActor.role,
          departmentId: currentActor.departmentId?.toString() ?? null,
          managerScope: currentActor.managerScope,
        },
        null,
        "MANAGE_CATALOGUE",
      );

      const normalizedName = normalizeName(input.name);

      const existingSkill = await Skill.findOne({
        normalizedName,
      }).session(session);

      if (existingSkill) {
        throw new Error("A skill with this name already exists");
      }

      const createdSkills = await Skill.create(
        [
          {
            name: input.name,
            normalizedName,
            category: input.category,
            description: input.description,
            createdBy: actorId,
            status: SkillStatus.ACTIVE,
          },
        ],
        { session },
      );

      const skill = createdSkills[0];

      if (!skill) {
        throw new Error("Unable to create skill");
      }

      await createActivityLog(
        {
          actorId,
          action: ActivityAction.SKILL_CREATED,
          resourceType: "SKILL",
          resourceId: skill._id,
          description: `Created skill: ${skill.name}`,
          metadata: {
            name: skill.name,
            category: skill.category,
          },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
        session,
      );

      createdSkill = skill;
    });

    if (!createdSkill) {
      throw new Error("Unable to create skill");
    }

    return createdSkill;
  } finally {
    await session.endSession();
  }
};

export const listSkills = async (
  filters?: {
    search?: string;
    category?: string;
    status?: SkillStatus;
  },
  actor?: SkillActor,
) => {
  if (filters?.status === SkillStatus.INACTIVE) {
    if (!actor) {
      throw new SkillAuthorizationError(
        "You are not authorized to view inactive catalogue skills.",
      );
    }

    authorizeSkillAction(actor, null, "MANAGE_CATALOGUE");
  }

  const query: Record<string, unknown> = {};

  query.status = filters?.status ?? SkillStatus.ACTIVE;

  if (filters?.category) {
    query.category = filters.category;
  }

  if (filters?.search?.trim()) {
    query.normalizedName = {
      $regex: filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
  }

  return Skill.find(query).sort({ name: 1 }).lean();
};

export const getSkillById = async (skillId: string, actor?: SkillActor) => {
  if (!mongoose.isValidObjectId(skillId)) {
    throw new Error("Invalid skill ID");
  }

  const skill = await Skill.findById(skillId).lean();

  if (!skill) {
    throw new Error("Skill not found");
  }

  if (skill.status === SkillStatus.INACTIVE) {
    if (!actor) {
      throw new SkillAuthorizationError(
        "You are not authorized to view inactive catalogue skills.",
      );
    }

    authorizeSkillAction(actor, null, "MANAGE_CATALOGUE");
  }

  return skill;
};

export const updateSkill = async (
  actor: SkillActor,
  skillId: string,
  input: UpdateSkillInput,
  context: SkillRequestContext = {},
) => {
  if (!mongoose.isValidObjectId(skillId)) {
    throw new Error("Invalid skill ID");
  }

  const actorId = validateActorId(actor);
  const session = await mongoose.startSession();

  let updatedSkill: InstanceType<typeof Skill> | null = null;

  try {
    await session.withTransaction(async () => {
      const currentActor = await getActor(actor.id, session);

      authorizeSkillAction(
        {
          id: currentActor._id.toString(),
          role: currentActor.role,
          departmentId: currentActor.departmentId?.toString() ?? null,
          managerScope: currentActor.managerScope,
        },
        null,
        "MANAGE_CATALOGUE",
      );

      const skill = await Skill.findById(skillId).session(session);

      if (!skill) {
        throw new Error("Skill not found");
      }

      if (input.name) {
        const normalizedName = normalizeName(input.name);

        const existingSkill = await Skill.findOne({
          normalizedName,
          _id: { $ne: skill._id },
        }).session(session);

        if (existingSkill) {
          throw new Error("A skill with this name already exists");
        }

        skill.name = input.name;
      }

      if (input.category !== undefined) {
        skill.category = input.category;
      }

      if (input.description !== undefined) {
        skill.description = input.description ?? undefined;
      }

      if (input.status !== undefined) {
        skill.status = input.status;
      }

      skill.updatedBy = actorId;

      await skill.save({ session });

      await createActivityLog(
        {
          actorId,
          action: ActivityAction.SKILL_UPDATED,
          resourceType: "SKILL",
          resourceId: skill._id,
          description: `Updated skill: ${skill.name}`,
          metadata: {
            changes: input,
          },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
        session,
      );

      updatedSkill = skill;
    });

    if (!updatedSkill) {
      throw new Error("Unable to update skill");
    }

    return updatedSkill;
  } finally {
    await session.endSession();
  }
};
