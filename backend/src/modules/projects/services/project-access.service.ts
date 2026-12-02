
import mongoose, { type ClientSession } from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../users/models/user.model.js';

import Project from '../models/project.model.js';

import ProjectPermissionModel, {
  ProjectPermission,
} from '../models/project-permission.model.js';

import {
  canViewProject,
  type ProjectAccessUser,
} from '../policies/project-access.policy.js';

export const canUserViewProject = async (
  userId: string,
  projectId: string,
  session?: ClientSession,
): Promise<boolean> => {
  if (!mongoose.isValidObjectId(userId)) {
    throw new Error('Invalid user ID.');
  }

  if (!mongoose.isValidObjectId(projectId)) {
    throw new Error('Invalid project ID.');
  }

  const userQuery = User.findById(userId).select(
    'role departmentId managerScope accountStatus employmentStatus',
  );

  if (session) {
    userQuery.session(session);
  }

  const user = await userQuery.lean();

  if (!user) {
    throw new Error('User not found.');
  }

  if (
    user.accountStatus !== AccountStatus.ACTIVE ||
    user.employmentStatus !== EmploymentStatus.ACTIVE
  ) {
    throw new Error('User account or employment is not active.');
  }

  const projectQuery = Project.findById(projectId);

  if (session) {
    projectQuery.session(session);
  }

  const project = await projectQuery.lean();

  if (!project) {
    throw new Error('Project not found.');
  }

  const accessUser: ProjectAccessUser = {
    id: user._id.toString(),
    role: user.role,
    departmentId: user.departmentId?.toString() ?? null,
    managerScope: user.managerScope,
    delegatedPermissions: [],
  };

  if (
    user.role === UserRole.MINI_ADMIN ||
    user.role === UserRole.STAKEHOLDER
  ) {
    const permissionQuery = ProjectPermissionModel.findOne({
      projectId: project._id,
      userId: user._id,
      permission: ProjectPermission.VIEW_PROJECT,
      revokedAt: null,
    }).select('_id');

    if (session) {
      permissionQuery.session(session);
    }

    const activePermission = await permissionQuery.lean();

    if (activePermission) {
      accessUser.delegatedPermissions = [
        ProjectPermission.VIEW_PROJECT,
      ];
    }
  }

  return canViewProject(accessUser, {
    departmentId: project.departmentId.toString(),
    ownerId: project.ownerId.toString(),
    projectMembers: project.projectMembers.map((member) => ({
      userId: member.userId.toString(),
    })),
  });
};
