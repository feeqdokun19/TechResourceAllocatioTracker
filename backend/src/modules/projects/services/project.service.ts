import mongoose from "mongoose";

import Department, {
  DepartmentStatus,
} from "../../departments/models/department.model.js";

import User, {
  AccountStatus,
  EmploymentStatus,
  ManagerScope,
  UserRole,
} from "../../users/models/user.model.js";

import Project from "../models/project.model.js";

import { canUserViewProject } from "./project-access.service.js";

import ProjectPermissionModel, {
  ProjectPermission,
} from "../models/project-permission.model.js";

import Task from "../../tasks/models/task.model.js";

import TaskAssignment, {
  TaskAssignmentStatus,
} from "../../tasks/models/task-assignment.model.js";

import ResourceAllocation, {
  ResourceAllocationStatus,
} from "../../resources/models/resource-allocation.model.js";

import type { ProjectAccessUser } from "../policies/project-access.policy.js";

import type { CreateProjectInput } from "../validators/project.validator.js";

import type { AddProjectMemberInput } from "../validators/project.validator.js";

import { ActivityAction } from "../../audit/models/activity-log.model.js";

import { createActivityLog } from "../../audit/services/activity-log.service.js";

import type { UpdateProjectInput } from "../validators/project.validator.js";

export const createProject = async (
  input: CreateProjectInput,
  creatorId: string,
  creatorRole: UserRole,
) => {
  if (creatorRole !== UserRole.SUPER_ADMIN && creatorRole !== UserRole.ADMIN) {
    throw new Error("Only SUPER_ADMIN and ADMIN can create projects.");
  }

  if (!mongoose.isValidObjectId(creatorId)) {
    throw new Error("Invalid project creator ID.");
  }

  const session = await mongoose.startSession();

  try {
    let createdProject = null;

    await session.withTransaction(async () => {
      // Verify that the selected department exists and is active.
      const department = await Department.findOne({
        _id: input.departmentId,
        status: DepartmentStatus.ACTIVE,
      }).session(session);

      if (!department) {
        throw new Error("Department does not exist or is inactive.");
      }

      // Verify that the selected owner is an active Resource Manager.
      const owner = await User.findOne({
        _id: input.ownerId,
        role: UserRole.RESOURCE_MANAGER,
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
      })
        .select("role departmentId managerScope accountStatus employmentStatus")
        .session(session);

      if (!owner) {
        throw new Error("Project owner must be an active Resource Manager.");
      }

      // Enforce Resource Manager ownership scope.
      if (owner.managerScope === ManagerScope.CENTRAL) {
        if (owner.departmentId) {
          throw new Error(
            "Central Resource Managers must not belong to a department.",
          );
        }
      } else if (owner.managerScope === ManagerScope.DEPARTMENTAL) {
        if (
          !owner.departmentId ||
          owner.departmentId.toString() !== input.departmentId
        ) {
          throw new Error(
            "Departmental Resource Managers can only own projects within their assigned department.",
          );
        }
      } else {
        throw new Error("Project owner has an invalid Resource Manager scope.");
      }

      // Create the project using the authenticated creator's identity.
      const project = new Project({
        name: input.name,
        code: input.code,
        description: input.description ?? "",
        departmentId: department._id,
        ownerId: owner._id,
        createdBy: new mongoose.Types.ObjectId(creatorId),
        startDate: input.startDate,
        targetEndDate: input.targetEndDate,
        status: "PLANNING",
        priority: input.priority ?? "MEDIUM",
        progress: 0,
        projectMembers: [],
      });

      await project.save({ session });

      await createActivityLog(
        {
          actorId: new mongoose.Types.ObjectId(creatorId),
          action: ActivityAction.PROJECT_CREATED,
          resourceType: "PROJECT",
          resourceId: project._id,
          description: `Created project "${project.name}".`,
          metadata: {
            projectCode: project.code,
            departmentId: department._id.toString(),
            ownerId: owner._id.toString(),
          },
        },
        session,
      );

      createdProject = project;
    });

    if (!createdProject) {
      throw new Error("Project creation failed.");
    }

    return createdProject;
  } catch (error: unknown) {
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      throw new Error("A project with this code already exists.");
    }

    throw error;
  } finally {
    await session.endSession();
  }
};

export const getProjectsForUser = async (user: ProjectAccessUser) => {
  if (!mongoose.isValidObjectId(user.id)) {
    throw new Error("Invalid user ID.");
  }

  const userId = new mongoose.Types.ObjectId(user.id);

  let filter: Record<string, unknown>;

  switch (user.role) {
    case UserRole.SUPER_ADMIN:
    case UserRole.ADMIN:
      filter = {};
      break;

    case UserRole.RESOURCE_MANAGER:
      if (user.managerScope === ManagerScope.CENTRAL) {
        filter = {};
      } else if (
        user.managerScope === ManagerScope.DEPARTMENTAL &&
        user.departmentId &&
        mongoose.isValidObjectId(user.departmentId)
      ) {
        filter = {
          departmentId: new mongoose.Types.ObjectId(user.departmentId),
        };
      } else {
        filter = { _id: { $in: [] } };
      }
      break;

    case UserRole.DEVELOPER:
      filter = {
        "projectMembers.userId": userId,
      };
      break;

    case UserRole.MINI_ADMIN:
    case UserRole.STAKEHOLDER: {
      const requiredPermission = ProjectPermission.VIEW_PROJECT;

      const activePermissions = await ProjectPermissionModel.find({
        userId,
        permission: requiredPermission,
        revokedAt: null,
      })
        .select("projectId")
        .lean();

      const projectIds = activePermissions.map(
        (permission) => permission.projectId,
      );

      filter = {
        _id: { $in: projectIds },
      };
      break;
    }

    default:
      filter = { _id: { $in: [] } };
      break;
  }

  return Project.find(filter).sort({ createdAt: -1 }).lean();
};

export const getProjectForUser = async (
  projectId: string,
  userId: string,
) => {
  if (!mongoose.isValidObjectId(projectId)) {
    throw new Error("Invalid project ID.");
  }

  if (!mongoose.isValidObjectId(userId)) {
    throw new Error("Invalid user ID.");
  }

  const canView = await canUserViewProject(userId, projectId);

  if (!canView) {
    throw new Error("Project not found.");
  }

  const project = await Project.findById(projectId)
    .populate({
      path: "departmentId",
      select: "name code description status",
    })
    .populate({
      path: "ownerId",
      select: "firstName lastName email employeeId role designation",
    })
    .populate({
      path: "createdBy",
      select: "firstName lastName email employeeId role designation",
    })
    .populate({
      path: "projectMembers.userId",
      select: "firstName lastName email employeeId role designation departmentId",
    })
    .populate({
      path: "projectMembers.addedBy",
      select: "firstName lastName employeeId role",
    })
    .lean();

  if (!project) {
    throw new Error("Project not found.");
  }

  return project;
};

export const updateProject = async (
  projectId: string,
  input: UpdateProjectInput,
  actorId: string,
  actorRole: UserRole,
  ipAddress?: string,
  userAgent?: string,
) => {
  if (!mongoose.isValidObjectId(projectId)) {
    throw new Error("Invalid project ID.");
  }

  if (!mongoose.isValidObjectId(actorId)) {
    throw new Error("Invalid user ID.");
  }

  if (
    actorRole !== UserRole.SUPER_ADMIN &&
    actorRole !== UserRole.ADMIN &&
    actorRole !== UserRole.MINI_ADMIN
  ) {
    throw new Error("You are not authorised to update this project.");
  }

  const projectObjectId = new mongoose.Types.ObjectId(projectId);
  const actorObjectId = new mongoose.Types.ObjectId(actorId);

  const session = await mongoose.startSession();

  try {
    let updatedProject = null;

    await session.withTransaction(async () => {
      const project = await Project.findById(projectObjectId).session(session);

      if (!project) {
        throw new Error("Project not found.");
      }

      if (actorRole === UserRole.MINI_ADMIN) {
        const canView = await canUserViewProject(actorId, projectId, session);

        if (!canView) {
          throw new Error(
            "You must have active VIEW_PROJECT permission to manage this project.",
          );
        }

        const permission = await ProjectPermissionModel.findOne({
          projectId: projectObjectId,
          userId: actorObjectId,
          permission: ProjectPermission.UPDATE_PROJECT_DETAILS,
          revokedAt: null,
        }).session(session);

        if (!permission) {
          throw new Error("You do not have permission to update this project.");
        }
      }

      const proposedStartDate = input.startDate ?? project.startDate;
      const proposedTargetEndDate =
        input.targetEndDate ?? project.targetEndDate;

      if (proposedTargetEndDate < proposedStartDate) {
        throw new Error("Target end date cannot be earlier than start date.");
      }

      const previousValues: Record<string, unknown> = {};
      const updatedFields: string[] = [];

      for (const [field, value] of Object.entries(input)) {
        previousValues[field] = project.get(field);

        project.set(field, value);

        updatedFields.push(field);
      }

      await project.save({ session });

      await createActivityLog(
        {
          actorId: actorObjectId,
          action: ActivityAction.PROJECT_UPDATED,
          resourceType: "PROJECT",
          resourceId: projectObjectId,
          description: `Project ${project.code} details updated.`,
          metadata: {
            updatedFields,
            previousValues,
            newValues: input,
          },
          ipAddress,
          userAgent,
        },
        session,
      );

      updatedProject = project;
    });

    if (!updatedProject) {
      throw new Error("Project update failed.");
    }

    return updatedProject;
  } finally {
    await session.endSession();
  }
};

export const addProjectMember = async (
  projectId: string,
  input: AddProjectMemberInput,
  actorId: string,
  actorRole: UserRole,
  ipAddress?: string,
  userAgent?: string,
) => {
  if (!mongoose.isValidObjectId(projectId)) {
    throw new Error("Invalid project ID.");
  }

  if (
    !mongoose.isValidObjectId(input.userId) ||
    !mongoose.isValidObjectId(actorId)
  ) {
    throw new Error("One or more supplied IDs are invalid.");
  }

  if (
    actorRole !== UserRole.SUPER_ADMIN &&
    actorRole !== UserRole.ADMIN &&
    actorRole !== UserRole.MINI_ADMIN
  ) {
    throw new Error("You are not authorised to manage project members.");
  }

  const projectObjectId = new mongoose.Types.ObjectId(projectId);
  const actorObjectId = new mongoose.Types.ObjectId(actorId);
  const memberObjectId = new mongoose.Types.ObjectId(input.userId);

  const session = await mongoose.startSession();

  try {
    let updatedProject = null;

    await session.withTransaction(async () => {
      const project = await Project.findById(projectObjectId).session(session);

      if (!project) {
        throw new Error("Project not found.");
      }

      if (actorRole === UserRole.MINI_ADMIN) {
        const canView = await canUserViewProject(actorId, projectId, session);

        if (!canView) {
          throw new Error(
            "You must have active VIEW_PROJECT permission to manage this project.",
          );
        }

        const permission = await ProjectPermissionModel.findOne({
          projectId: projectObjectId,
          userId: actorObjectId,
          permission: ProjectPermission.MANAGE_PROJECT_MEMBERS,
          revokedAt: null,
        }).session(session);

        if (!permission) {
          throw new Error(
            "You do not have permission to manage project members.",
          );
        }
      }

      const member = await User.findById(memberObjectId)
        .select("role accountStatus employmentStatus")
        .session(session);

      if (!member) {
        throw new Error("Project member not found.");
      }

      if (member.role !== UserRole.DEVELOPER) {
        throw new Error(
          "Only DEVELOPER accounts can be added to project members.",
        );
      }

      if (
        member.accountStatus !== AccountStatus.ACTIVE ||
        member.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          "Developer must have an active account and active employment.",
        );
      }

      const alreadyMember = project.projectMembers.some(
        (existingMember) =>
          existingMember.userId.toString() === memberObjectId.toString(),
      );

      if (alreadyMember) {
        throw new Error("This developer is already a member of the project.");
      }

      project.projectMembers.push({
        userId: memberObjectId,
        addedBy: actorObjectId,
        addedAt: new Date(),
      });

      await project.save({ session });

      await createActivityLog(
        {
          actorId: actorObjectId,
          action: ActivityAction.PROJECT_MEMBER_ADDED,
          resourceType: "PROJECT",
          resourceId: projectObjectId,
          targetUserId: memberObjectId,
          description: `Developer ${memberObjectId} added to project ${project.code}.`,
          metadata: {
            memberRole: member.role,
          },
          ipAddress,
          userAgent,
        },
        session,
      );

      updatedProject = project;
    });

    if (!updatedProject) {
      throw new Error("Project member addition failed.");
    }

    return updatedProject;
  } finally {
    await session.endSession();
  }
};

export const removeProjectMember = async (
  projectId: string,
  userId: string,
  actorId: string,
  actorRole: UserRole,
  ipAddress?: string,
  userAgent?: string,
) => {
  if (
    !mongoose.isValidObjectId(projectId) ||
    !mongoose.isValidObjectId(userId) ||
    !mongoose.isValidObjectId(actorId)
  ) {
    throw new Error("One or more supplied IDs are invalid.");
  }

  if (
    actorRole !== UserRole.SUPER_ADMIN &&
    actorRole !== UserRole.ADMIN &&
    actorRole !== UserRole.MINI_ADMIN
  ) {
    throw new Error("You are not authorised to manage project members.");
  }

  const projectObjectId = new mongoose.Types.ObjectId(projectId);
  const memberObjectId = new mongoose.Types.ObjectId(userId);
  const actorObjectId = new mongoose.Types.ObjectId(actorId);

  const session = await mongoose.startSession();

  try {
    let updatedProject = null;

    await session.withTransaction(async () => {
      const project = await Project.findById(projectObjectId).session(session);

      if (!project) {
        throw new Error("Project not found.");
      }

      if (actorRole === UserRole.MINI_ADMIN) {
        const canView = await canUserViewProject(actorId, projectId, session);

        if (!canView) {
          throw new Error(
            "You must have active VIEW_PROJECT permission to manage this project.",
          );
        }

        const permission = await ProjectPermissionModel.findOne({
          projectId: projectObjectId,
          userId: actorObjectId,
          permission: ProjectPermission.MANAGE_PROJECT_MEMBERS,
          revokedAt: null,
        }).session(session);

        if (!permission) {
          throw new Error(
            "You do not have permission to manage project members.",
          );
        }
      }

      const memberIndex = project.projectMembers.findIndex(
        (existingMember) =>
          existingMember.userId.toString() === memberObjectId.toString(),
      );

      if (memberIndex === -1) {
        throw new Error("Developer is not a member of this project.");
      }

      const member = await User.findById(memberObjectId)
        .select("role")
        .session(session);

      if (!member || member.role !== UserRole.DEVELOPER) {
        throw new Error(
          "Only DEVELOPER accounts can be removed from project membership.",
        );
      }

      // Prevent removing developers who still have unresolved
      // task assignments in this project.
      const projectTasks = await Task.find({
        projectId: projectObjectId,
      })
        .select("_id")
        .session(session)
        .lean();

      const projectTaskIds = projectTasks.map((task) => task._id);

      if (projectTaskIds.length > 0) {
        const unresolvedAssignment = await TaskAssignment.findOne({
          taskId: { $in: projectTaskIds },
          userId: memberObjectId,
          unassignedAt: null,
          status: {
            $ne: TaskAssignmentStatus.COMPLETED,
          },
        })
          .select("_id status")
          .session(session)
          .lean();

        if (unresolvedAssignment) {
          throw new Error(
            "Developer cannot be removed while they have unresolved task assignments. Complete or unassign all active assignments first.",
          );
        }
      }

      project.projectMembers.splice(memberIndex, 1);

      const activeAllocation = await ResourceAllocation.findOne({
        projectId: projectObjectId,
        userId: memberObjectId,
        status: ResourceAllocationStatus.ACTIVE,
      })
        .select("_id")
        .session(session)
        .lean();

      if (activeAllocation) {
        throw new Error(
          "Developer cannot be removed while they have an active resource allocation on this project. Release or complete the allocation first.",
        );
      }

      await project.save({ session });

      await createActivityLog(
        {
          actorId: actorObjectId,
          action: ActivityAction.PROJECT_MEMBER_REMOVED,
          resourceType: "PROJECT",
          resourceId: projectObjectId,
          targetUserId: memberObjectId,
          description: `Developer ${memberObjectId} removed from project ${project.code}.`,
          metadata: {},
          ipAddress,
          userAgent,
        },
        session,
      );

      updatedProject = project;
    });

    if (!updatedProject) {
      throw new Error("Project member removal failed.");
    }

    return updatedProject;
  } finally {
    await session.endSession();
  }
};
