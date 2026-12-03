import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../users/models/user.model.js';

import Project, {
  ProjectStatus,
} from '../../projects/models/project.model.js';

import Department, {
  DepartmentStatus,
} from '../../departments/models/department.model.js';

import Skill, {
  SkillStatus,
} from '../../skills/models/skill.model.js';

import EmployeeSkill, {
  SkillVerificationStatus,
} from '../../skills/models/employee-skill.model.js';

import {
  authorizeResourceAllocation,
} from '../policies/resource-allocation.policy.js';

import {
  getResourceCapacitySummary,
} from './resource-capacity.service.js';

import {
  ResourceMatchMode,
} from '../validators/resource-discovery.validator.js';

import type {
  DiscoverResourcesInput,
} from '../validators/resource-discovery.validator.js';

const normalizeStartDate = (date: Date): Date =>
  new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
    ),
  );

const normalizeEndDate = (date: Date): Date =>
  new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );

export const discoverResources = async (
  actorId: string,
  input: DiscoverResourcesInput,
) => {
  if (
    !mongoose.isValidObjectId(actorId) ||
    !mongoose.isValidObjectId(input.projectId)
  ) {
    throw new Error('One or more supplied IDs are invalid.');
  }

  const startDate = normalizeStartDate(input.startDate);
  const endDate = normalizeEndDate(input.endDate);

  if (startDate > endDate) {
    throw new Error('A valid discovery date range is required.');
  }

  const actor = await User.findById(actorId).select(
    'role accountStatus employmentStatus departmentId managerScope',
  );

  if (!actor) {
    throw new Error('Discovery manager not found.');
  }

  if (
    actor.accountStatus !== AccountStatus.ACTIVE ||
    actor.employmentStatus !== EmploymentStatus.ACTIVE
  ) {
    throw new Error(
      'Discovery manager must have an active account and active employment.',
    );
  }

  const project = await Project.findById(input.projectId);

  if (!project) {
    throw new Error('Project not found.');
  }

  if (
    project.status !== ProjectStatus.PLANNING &&
    project.status !== ProjectStatus.ACTIVE
  ) {
    throw new Error(
      'Resources can only be discovered for PLANNING or ACTIVE projects.',
    );
  }

  if (
    startDate < normalizeStartDate(project.startDate) ||
    endDate > normalizeEndDate(project.targetEndDate)
  ) {
    throw new Error(
      'Discovery dates must fall within the project date range.',
    );
  }

  const projectDepartment = await Department.findOne({
    _id: project.departmentId,
    status: DepartmentStatus.ACTIVE,
  });

  if (!projectDepartment) {
    throw new Error('Project department must be active.');
  }

  const allocationActor = {
    id: actor._id.toString(),
    role: actor.role,
    departmentId: actor.departmentId ?? null,
    managerScope: actor.managerScope,
  };

  authorizeResourceAllocation(
    allocationActor,
    {
      departmentId: project.departmentId,
    },
  );

  const requestedSkillIds = input.requiredSkills.map(
    (skillId) => new mongoose.Types.ObjectId(skillId),
  );

  const activeSkills = await Skill.find({
    _id: { $in: requestedSkillIds },
    status: SkillStatus.ACTIVE,
  })
    .select('_id name category')
    .lean();

  if (activeSkills.length !== requestedSkillIds.length) {
    throw new Error(
      'One or more requested skills are missing or inactive.',
    );
  }

  const eligibleDepartments = await Department.find({
    status: DepartmentStatus.ACTIVE,
  })
    .select('_id')
    .lean();

  const eligibleDepartmentIds = eligibleDepartments.map(
    (department) => department._id,
  );

  const candidates = await User.find({
    role: UserRole.DEVELOPER,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId: { $in: eligibleDepartmentIds },
  })
    .select(
      'employeeId designation departmentId professionalProfile weeklyCapacityHours',
    )
    .lean();

  const candidateIds = candidates.map(
    (candidate) => candidate._id,
  );

  const verifiedEmployeeSkills = await EmployeeSkill.find({
    userId: { $in: candidateIds },
    skillId: { $in: requestedSkillIds },
    verificationStatus: SkillVerificationStatus.VERIFIED,
    removedAt: null,
  })
    .select('userId skillId competencyLevel')
    .lean();

  const skillsByEmployee = new Map<
    string,
    Map<string, string>
  >();

  for (const employeeSkill of verifiedEmployeeSkills) {
    const userId = employeeSkill.userId.toString();
    const skillId = employeeSkill.skillId.toString();

    if (!skillsByEmployee.has(userId)) {
      skillsByEmployee.set(userId, new Map());
    }

    skillsByEmployee.get(userId)!.set(
      skillId,
      employeeSkill.competencyLevel,
    );
  }

  const projectMemberIds = new Set(
    project.projectMembers.map(
      (member) => member.userId.toString(),
    ),
  );

  const results = await Promise.all(
    candidates.map(async (candidate) => {
      if (!candidate.departmentId) {
        return null;
      }

      try {
        authorizeResourceAllocation(
          allocationActor,
          {
            departmentId: candidate.departmentId,
          },
        );
      } catch {
        return null;
      }

      const employeeSkills =
        skillsByEmployee.get(candidate._id.toString()) ??
        new Map<string, string>();

      const matchedSkills = activeSkills
        .filter((skill) =>
          employeeSkills.has(skill._id.toString()),
        )
        .map((skill) => ({
          skillId: skill._id.toString(),
          name: skill.name,
          category: skill.category,
          competencyLevel: employeeSkills.get(
            skill._id.toString(),
          )!,
        }));

      const matchedSkillCount = matchedSkills.length;

      const matchesRequirements =
        input.matchMode === ResourceMatchMode.ALL
          ? matchedSkillCount === activeSkills.length
          : matchedSkillCount > 0;

      if (!matchesRequirements) {
        return null;
      }

      const capacity = await getResourceCapacitySummary(
        candidate._id.toString(),
        startDate,
        endDate,
      );

      const hasSufficientCapacity =
        !capacity.isOverallocated &&
        capacity.minimumAvailableHours >= input.requestedHours;

      const isProjectMember = projectMemberIds.has(
        candidate._id.toString(),
      );

      const allocationReady =
        isProjectMember && hasSufficientCapacity;

      return {
        employee: {
          id: candidate._id.toString(),
          employeeId: candidate.employeeId,
          designation: candidate.designation,
          departmentId: candidate.departmentId.toString(),
          professionalProfile: candidate.professionalProfile,
        },

        matchedSkills,

        matchedSkillCount,
        requiredSkillCount: activeSkills.length,

        matchPercentage: Math.round(
          (matchedSkillCount / activeSkills.length) * 100,
        ),

        isProjectMember,

        capacity: {
          ...capacity,
          requestedHours: input.requestedHours,
          hasSufficientCapacity,
        },

        allocationReady,
      };
    }),
  );

  const matchedCandidates = results
    .filter((candidate) => candidate !== null)
    .sort((a, b) => {
      if (a.allocationReady !== b.allocationReady) {
        return a.allocationReady ? -1 : 1;
      }

      if (
        a.matchPercentage !== b.matchPercentage
      ) {
        return b.matchPercentage - a.matchPercentage;
      }

      return (
        b.capacity.minimumAvailableHours -
        a.capacity.minimumAvailableHours
      );
    });

  return {
    project: {
      id: project._id.toString(),
      name: project.name,
      code: project.code,
      departmentId: project.departmentId.toString(),
    },

    criteria: {
      requiredSkills: activeSkills.map((skill) => ({
        id: skill._id.toString(),
        name: skill.name,
        category: skill.category,
      })),
      matchMode: input.matchMode,
      startDate,
      endDate,
      requestedHours: input.requestedHours,
    },

    summary: {
      totalCandidates: matchedCandidates.length,
      allocationReadyCandidates: matchedCandidates.filter(
        (candidate) => candidate.allocationReady,
      ).length,
      candidatesRequiringProjectMembership:
        matchedCandidates.filter(
          (candidate) => !candidate.isProjectMember,
        ).length,
      candidatesWithoutSufficientCapacity:
        matchedCandidates.filter(
          (candidate) =>
            !candidate.capacity.hasSufficientCapacity,
        ).length,
    },

    candidates: matchedCandidates,
  };
};
