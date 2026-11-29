
import mongoose from 'mongoose';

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
  canManageProjectPermissions,
  isProjectPermissionAllowedForRecipient,
} from '../policies/project-permission.policy.js';

import {
  ActivityAction,
} from '../../audit/models/activity-log.model.js';

import {
  createActivityLog,
} from '../../audit/services/activity-log.service.js';

interface ManageProjectPermissionInput {
  projectId: string;
  userId: string;
  permission: ProjectPermission;
  actorId: string;
  actorRole: UserRole;
}

const validatePermissionManager = (
  actorRole: UserRole,
): void => {
  if (
    actorRole !== UserRole.SUPER_ADMIN &&
    actorRole !== UserRole.ADMIN
  ) {
    throw new Error(
      'Only SUPER_ADMIN and ADMIN can manage project permissions.',
    );
  }
};

const validateRecipientPermission = (
  recipientRole: UserRole,
  permission: ProjectPermission,
): void => {
  if (recipientRole === UserRole.MINI_ADMIN) {
    return;
  }

  if (
    recipientRole === UserRole.STAKEHOLDER &&
    permission === ProjectPermission.VIEW_PROJECT
  ) {
    return;
  }

  throw new Error(
    'This permission is not allowed for the recipient role.',
  );
};

const validateObjectIds = (
  projectId: string,
  userId: string,
  actorId: string,
): void => {
  if (
    !mongoose.isValidObjectId(projectId) ||
    !mongoose.isValidObjectId(userId) ||
    !mongoose.isValidObjectId(actorId)
  ) {
    throw new Error('One or more supplied IDs are invalid.');
  }
};

export const grantProjectPermission = async (
  input: ManageProjectPermissionInput,
  requestContext?: {
    ipAddress?: string;
    userAgent?: string;
  },
) => {

  validateObjectIds(
    input.projectId,
    input.userId,
    input.actorId,
  );

  if (!Object.values(ProjectPermission).includes(input.permission)) {
    throw new Error('Invalid project permission.');
  }

  const session = await mongoose.startSession();

  try {
    let createdPermission = null;

    await session.withTransaction(async () => {
      const project = await Project.findById(input.projectId)
        .session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      const recipient = await User.findById(input.userId)
        .select('role accountStatus employmentStatus')
        .session(session);

      if (!recipient) {
        throw new Error('Permission recipient not found.');
      }

      if (
        recipient.accountStatus !== AccountStatus.ACTIVE ||
        recipient.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Permission recipient must have an active account and active employment.',
        );
      }

if (
  !isProjectPermissionAllowedForRecipient(
    recipient.role,
    input.permission,
  )
) {
  throw new Error(
    'This permission is not allowed for the recipient role.',
  );
}

      const existingGrant = await ProjectPermissionModel.findOne({
        projectId: input.projectId,
        userId: input.userId,
        permission: input.permission,
        revokedAt: null,
      }).session(session);

      if (existingGrant) {
        throw new Error(
          'This project permission is already active for the user.',
        );
      }

      const [permission] = await ProjectPermissionModel.create(
  [
    {
            projectId: project._id,
            userId: recipient._id,
            permission: input.permission,
            grantedBy: new mongoose.Types.ObjectId(input.actorId),
            grantedAt: new Date(),
            revokedBy: null,
            revokedAt: null,
            revocationReason: '',
          },
        ],
        { session },
      );

      if (!permission) {
        throw new Error('Project permission creation failed.');
      }

      await createActivityLog(
        {
          actorId: new mongoose.Types.ObjectId(input.actorId),
          action: ActivityAction.PROJECT_PERMISSION_GRANTED,
          resourceType: 'PROJECT',
          resourceId: project._id,
          targetUserId: recipient._id,
          description: `Granted ${input.permission} permission to ${recipient._id} for project ${project._id}.`,
          metadata: {
            permissionId: permission._id.toString(),
            permission: input.permission,
            recipientRole: recipient.role,
          },
          ipAddress: requestContext?.ipAddress,
          userAgent: requestContext?.userAgent,
        },
        session,
      );

      createdPermission = permission;
    });

    if (!createdPermission) {
      throw new Error('Project permission grant failed.');
    }

    return createdPermission;
  } catch (error: unknown) {
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      throw new Error(
        'This project permission is already active for the user.',
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
};

export const revokeProjectPermission = async (
  input: ManageProjectPermissionInput & {
    revocationReason?: string;
  },
  requestContext?: {
    ipAddress?: string;
    userAgent?: string;
  },
) => {
if (!canManageProjectPermissions(input.actorRole)) {
  throw new Error(
    'Only SUPER_ADMIN and ADMIN can manage project permissions.',
  );
}

  validateObjectIds(
    input.projectId,
    input.userId,
    input.actorId,
  );

  if (!Object.values(ProjectPermission).includes(input.permission)) {
    throw new Error('Invalid project permission.');
  }

  const reason = input.revocationReason?.trim() ?? '';

  if (reason.length > 500) {
    throw new Error(
      'Revocation reason cannot exceed 500 characters.',
    );
  }

  const session = await mongoose.startSession();

  try {
    let revokedPermission = null;

    await session.withTransaction(async () => {
      const project = await Project.findById(input.projectId)
        .session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      const permission = await ProjectPermissionModel.findOne({
        projectId: input.projectId,
        userId: input.userId,
        permission: input.permission,
        revokedAt: null,
      }).session(session);

      if (!permission) {
        throw new Error(
          'No active matching project permission was found.',
        );
      }

      const now = new Date();

      permission.revokedBy = new mongoose.Types.ObjectId(
        input.actorId,
      );
      permission.revokedAt = now;
      permission.revocationReason = reason;

      await permission.save({ session });

      await createActivityLog(
        {
          actorId: new mongoose.Types.ObjectId(input.actorId),
          action: ActivityAction.PROJECT_PERMISSION_REVOKED,
          resourceType: 'PROJECT',
          resourceId: project._id,
          targetUserId: permission.userId,
          description: `Revoked ${input.permission} permission from ${permission.userId} for project ${project._id}.`,
          metadata: {
            permissionId: permission._id.toString(),
            permission: input.permission,
            revocationReason: reason,
          },
          ipAddress: requestContext?.ipAddress,
          userAgent: requestContext?.userAgent,
        },
        session,
      );

      revokedPermission = permission;
    });

    if (!revokedPermission) {
      throw new Error('Project permission revocation failed.');
    }

    return revokedPermission;
  } finally {
    await session.endSession();
  }
};
