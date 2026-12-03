import mongoose from 'mongoose';

import EmployeeSkill, {
  SkillVerificationDecision,
  SkillVerificationStatus,
} from '../models/employee-skill.model.js';

import Skill, {
  SkillStatus,
} from '../models/skill.model.js';

import type {
  VerifyEmployeeSkillInput,
} from '../validators/employee-skill.validator.js';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../users/models/user.model.js';

import { ActivityAction } from '../../audit/models/activity-log.model.js';
import { createActivityLog } from '../../audit/services/activity-log.service.js';

import {
  authorizeSkillAction,
  SkillAuthorizationError,
} from '../policies/skill.policy.js';

import type { SkillActor } from '../policies/skill.policy.js';

import type {
  CreateEmployeeSkillInput,
} from '../validators/employee-skill.validator.js';

import type {
  SkillRequestContext,
} from './skill.service.js';

const eligibleEmployeeRoles = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.MINI_ADMIN,
  UserRole.RESOURCE_MANAGER,
  UserRole.DEVELOPER,
];

const validateObjectId = (
  value: string,
  label: string,
): mongoose.Types.ObjectId => {
  if (!mongoose.isValidObjectId(value)) {
    throw new Error(`Invalid ${label} ID`);
  }

  return new mongoose.Types.ObjectId(value);
};

const getActiveActor = async (
  actorId: string,
  session: mongoose.ClientSession,
) => {
  const actor = await User.findById(actorId)
    .select(
      'role accountStatus employmentStatus departmentId managerScope',
    )
    .session(session);

  if (!actor) {
    throw new Error('User not found');
  }

  if (
    actor.accountStatus !== AccountStatus.ACTIVE ||
    actor.employmentStatus !== EmploymentStatus.ACTIVE
  ) {
    throw new SkillAuthorizationError(
      'Your account and employment must be active.',
    );
  }

  return actor;
};

const getActiveEmployee = async (
  userId: string,
  session: mongoose.ClientSession,
) => {
  const employee = await User.findById(userId)
    .select(
      'role accountStatus employmentStatus departmentId',
    )
    .session(session);

  if (!employee) {
    throw new Error('Employee not found');
  }

  if (
    employee.accountStatus !== AccountStatus.ACTIVE ||
    employee.employmentStatus !== EmploymentStatus.ACTIVE
  ) {
    throw new Error(
      'Skills can only be managed for active employees.',
    );
  }

  if (!eligibleEmployeeRoles.includes(employee.role)) {
    throw new SkillAuthorizationError(
      'This user is not eligible for employee skill management.',
    );
  }

  return employee;
};

const authorizeEmployeeSkillAction = (
  actor: Awaited<ReturnType<typeof getActiveActor>>,
  employee: Awaited<ReturnType<typeof getActiveEmployee>>,
  action: 'VIEW' | 'MANAGE' | 'VERIFY',
) => {
  const skillActor: SkillActor = {
    id: actor._id.toString(),
    role: actor.role,
    departmentId: actor.departmentId?.toString() ?? null,
    managerScope: actor.managerScope,
  };

  authorizeSkillAction(
    skillActor,
    {
      _id: employee._id,
      departmentId: employee.departmentId,
    },
    action,
  );
};

export const addEmployeeSkill = async (
  actor: SkillActor,
  userId: string,
  skillId: string,
  input: CreateEmployeeSkillInput,
  context: SkillRequestContext = {},
) => {
  const actorId = validateObjectId(actor.id, 'actor');
  const targetId = validateObjectId(userId, 'employee');
  const catalogueSkillId = validateObjectId(skillId, 'skill');

  const session = await mongoose.startSession();

  let savedEmployeeSkill: InstanceType<typeof EmployeeSkill> | null =
    null;

  try {
    await session.withTransaction(async () => {
      const currentActor = await getActiveActor(
        actorId.toString(),
        session,
      );

      const employee = await getActiveEmployee(
        targetId.toString(),
        session,
      );

      authorizeEmployeeSkillAction(
        currentActor,
        employee,
        'MANAGE',
      );

      const skill = await Skill.findOne({
        _id: catalogueSkillId,
        status: SkillStatus.ACTIVE,
      }).session(session);

      if (!skill) {
        throw new Error('Active catalogue skill not found');
      }

      let employeeSkill = await EmployeeSkill.findOne({
        userId: targetId,
        skillId: catalogueSkillId,
      }).session(session);

      if (employeeSkill && !employeeSkill.removedAt) {
        throw new Error(
          'This employee already has this skill.',
        );
      }

      let wasRestored = false;

      if (employeeSkill) {
        employeeSkill.competencyLevel = input.competencyLevel;
        employeeSkill.verificationStatus =
          SkillVerificationStatus.PENDING;
        employeeSkill.verifiedBy = null;
        employeeSkill.verifiedAt = null;
        employeeSkill.verificationNote = undefined;
        employeeSkill.notes = input.notes;
        employeeSkill.removedAt = null;
        employeeSkill.removedBy = null;
        wasRestored = true;
      } else {
        const created = await EmployeeSkill.create(
          [
            {
              userId: targetId,
              skillId: catalogueSkillId,
              competencyLevel: input.competencyLevel,
              verificationStatus: SkillVerificationStatus.PENDING,
              notes: input.notes,
            },
          ],
          { session },
        );

        employeeSkill = created[0] ?? null;

        if (!employeeSkill) {
          throw new Error('Unable to add employee skill');
        }
      }

      await employeeSkill.save({ session });

      await createActivityLog(
        {
          actorId,
          action: ActivityAction.EMPLOYEE_SKILL_ADDED,
          resourceType: 'EMPLOYEE_SKILL',
          resourceId: employeeSkill._id,
          targetUserId: targetId,
          description: `Added skill ${skill.name} to employee`,
          metadata: {
            skillId: skill._id,
            competencyLevel: input.competencyLevel,
            restored: wasRestored,
          },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
        session,
      );

      savedEmployeeSkill = employeeSkill;
    });

    if (!savedEmployeeSkill) {
      throw new Error('Unable to add employee skill');
    }

    return savedEmployeeSkill;
  } finally {
    await session.endSession();
  }
};

export const listEmployeeSkills = async (
  actor: SkillActor,
  userId: string,
) => {
  validateObjectId(actor.id, 'actor');
  const targetId = validateObjectId(userId, 'employee');

  const session = await mongoose.startSession();

  try {
    let employeeSkills: unknown[] = [];

    await session.withTransaction(async () => {
      const currentActor = await getActiveActor(
        actor.id,
        session,
      );

      const employee = await getActiveEmployee(
        targetId.toString(),
        session,
      );

      authorizeEmployeeSkillAction(
        currentActor,
        employee,
        'VIEW',
      );

      employeeSkills = await EmployeeSkill.find({
        userId: targetId,
        removedAt: null,
      })
        .populate('skillId')
        .sort({ createdAt: -1 })
        .session(session)
        .lean();
    });

    return employeeSkills;
  } finally {
    await session.endSession();
  }
};

export const updateEmployeeSkill = async (
  actor: SkillActor,
  userId: string,
  employeeSkillId: string,
  input: {
    competencyLevel?: CreateEmployeeSkillInput['competencyLevel'];
    notes?: string | null;
  },
  context: SkillRequestContext = {},
) => {
  const actorId = validateObjectId(actor.id, 'actor');
  const targetId = validateObjectId(userId, 'employee');
  const assignmentId = validateObjectId(
    employeeSkillId,
    'employee skill',
  );

  const session = await mongoose.startSession();

  let updatedSkill: InstanceType<typeof EmployeeSkill> | null =
    null;

  try {
    await session.withTransaction(async () => {
      const currentActor = await getActiveActor(
        actorId.toString(),
        session,
      );

      const employee = await getActiveEmployee(
        targetId.toString(),
        session,
      );

      authorizeEmployeeSkillAction(
        currentActor,
        employee,
        'MANAGE',
      );

      const employeeSkill = await EmployeeSkill.findOne({
        _id: assignmentId,
        userId: targetId,
        removedAt: null,
      }).session(session);

      if (!employeeSkill) {
        throw new Error('Employee skill not found');
      }

      const previousCompetencyLevel =
        employeeSkill.competencyLevel;

      if (input.competencyLevel !== undefined) {
        employeeSkill.competencyLevel =
          input.competencyLevel;

        if (
          input.competencyLevel !== previousCompetencyLevel
        ) {
          employeeSkill.verificationStatus =
            SkillVerificationStatus.PENDING;

          employeeSkill.verifiedBy = null;
          employeeSkill.verifiedAt = null;
          employeeSkill.verificationNote = undefined;
        }
      }

      if (input.notes !== undefined) {
        employeeSkill.notes = input.notes ?? undefined;
      }

      await employeeSkill.save({ session });

      await createActivityLog(
        {
          actorId,
          action: ActivityAction.EMPLOYEE_SKILL_UPDATED,
          resourceType: 'EMPLOYEE_SKILL',
          resourceId: employeeSkill._id,
          targetUserId: targetId,
          description: 'Updated employee skill',
          metadata: {
            previousCompetencyLevel,
            competencyLevel: employeeSkill.competencyLevel,
            changes: input,
          },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
        session,
      );

      updatedSkill = employeeSkill;
    });

    if (!updatedSkill) {
      throw new Error('Unable to update employee skill');
    }

    return updatedSkill;
  } finally {
    await session.endSession();
  }
};

export const removeEmployeeSkill = async (
  actor: SkillActor,
  userId: string,
  employeeSkillId: string,
  context: SkillRequestContext = {},
) => {
  const actorId = validateObjectId(actor.id, 'actor');
  const targetId = validateObjectId(userId, 'employee');
  const assignmentId = validateObjectId(
    employeeSkillId,
    'employee skill',
  );

  const session = await mongoose.startSession();

  let removedSkill: InstanceType<typeof EmployeeSkill> | null =
    null;

  try {
    await session.withTransaction(async () => {
      const currentActor = await getActiveActor(
        actorId.toString(),
        session,
      );

      const employee = await getActiveEmployee(
        targetId.toString(),
        session,
      );

      authorizeEmployeeSkillAction(
        currentActor,
        employee,
        'MANAGE',
      );

      const employeeSkill = await EmployeeSkill.findOne({
        _id: assignmentId,
        userId: targetId,
        removedAt: null,
      }).session(session);

      if (!employeeSkill) {
        throw new Error('Employee skill not found');
      }

      employeeSkill.removedAt = new Date();
      employeeSkill.removedBy = actorId;

      await employeeSkill.save({ session });

      await createActivityLog(
        {
          actorId,
          action: ActivityAction.EMPLOYEE_SKILL_REMOVED,
          resourceType: 'EMPLOYEE_SKILL',
          resourceId: employeeSkill._id,
          targetUserId: targetId,
          description: 'Removed employee skill',
          metadata: {
            skillId: employeeSkill.skillId,
            competencyLevel: employeeSkill.competencyLevel,
            verificationStatus: employeeSkill.verificationStatus,
          },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
        session,
      );

      removedSkill = employeeSkill;
    });

    if (!removedSkill) {
      throw new Error('Unable to remove employee skill');
    }

    return removedSkill;
  } finally {
    await session.endSession();
  }
};

export const verifyEmployeeSkill = async (
  actor: SkillActor,
  userId: string,
  employeeSkillId: string,
  input: VerifyEmployeeSkillInput,
  context: SkillRequestContext = {},
) => {
  const actorId = validateObjectId(actor.id, 'actor');
  const targetId = validateObjectId(userId, 'employee');
  const assignmentId = validateObjectId(
    employeeSkillId,
    'employee skill',
  );

  const session = await mongoose.startSession();

  let verifiedSkill: InstanceType<typeof EmployeeSkill> | null =
    null;

  try {
    await session.withTransaction(async () => {
      const currentActor = await getActiveActor(
        actorId.toString(),
        session,
      );

      const employee = await getActiveEmployee(
        targetId.toString(),
        session,
      );

      authorizeEmployeeSkillAction(
        currentActor,
        employee,
        'VERIFY',
      );

      const employeeSkill = await EmployeeSkill.findOne({
        _id: assignmentId,
        userId: targetId,
        removedAt: null,
      }).session(session);

      if (!employeeSkill) {
        throw new Error('Employee skill not found');
      }

      const reviewedAt = new Date();

      employeeSkill.verificationStatus =
        input.decision === SkillVerificationDecision.VERIFIED
          ? SkillVerificationStatus.VERIFIED
          : SkillVerificationStatus.REJECTED;

      employeeSkill.verifiedBy = actorId;
      employeeSkill.verifiedAt = reviewedAt;
      employeeSkill.verificationNote = input.note;

      employeeSkill.verificationHistory.push({
        decision: input.decision,
        reviewedBy: actorId,
        reviewedAt,
        note: input.note,
        competencyLevel: employeeSkill.competencyLevel,
      });

      await employeeSkill.save({ session });

      const isVerified =
        input.decision === SkillVerificationDecision.VERIFIED;

      await createActivityLog(
        {
          actorId,
          action: isVerified
            ? ActivityAction.EMPLOYEE_SKILL_VERIFIED
            : ActivityAction.EMPLOYEE_SKILL_REJECTED,
          resourceType: 'EMPLOYEE_SKILL',
          resourceId: employeeSkill._id,
          targetUserId: targetId,
          description: isVerified
            ? 'Verified employee skill'
            : 'Rejected employee skill',
          metadata: {
            decision: input.decision,
            competencyLevel: employeeSkill.competencyLevel,
            note: input.note,
          },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
        session,
      );
      let wasRestored = false;
      verifiedSkill = employeeSkill;
    });

    if (!verifiedSkill) {
      throw new Error('Unable to verify employee skill');
    }

    return verifiedSkill;
  } finally {
    await session.endSession();
  }
};