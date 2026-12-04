import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../users/models/user.model.js';

import Project from '../../projects/models/project.model.js';

import TaskApprovalDelegation from '../models/task-approval-delegation.model.js';

import { ActivityAction } from '../../audit/models/activity-log.model.js';

import { createActivityLog } from '../../audit/services/activity-log.service.js';

import { createNotification } from '../../notifications/services/notification.service.js';

import {
  NotificationCategory,
  NotificationEventType,
} from '../../notifications/models/notification.model.js';

interface ManageTaskApprovalDelegationInput {
  projectId: string;
  delegatedUserId: string;
  actorId: string;
}

interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

const authorizeProjectOwner = async (
  projectOwnerId: mongoose.Types.ObjectId,
  actorId: string,
  session: mongoose.ClientSession,
): Promise<void> => {
  const actor = await User.findById(actorId)
    .select('accountStatus employmentStatus')
    .session(session);

  if (!actor) {
    throw new Error('Delegation manager not found.');
  }

  if (
    actor.accountStatus !== AccountStatus.ACTIVE ||
    actor.employmentStatus !== EmploymentStatus.ACTIVE
  ) {
    throw new Error(
      'Project owner must have an active account and active employment.',
    );
  }

  if (projectOwnerId.toString() !== actor._id.toString()) {
    throw new Error(
      'Only the project owner can manage task approval delegations.',
    );
  }
};

const validateObjectIds = (
  projectId: string,
  delegatedUserId: string,
  actorId: string,
): void => {
  if (
    !mongoose.isValidObjectId(projectId) ||
    !mongoose.isValidObjectId(delegatedUserId) ||
    !mongoose.isValidObjectId(actorId)
  ) {
    throw new Error('One or more supplied IDs are invalid.');
  }
};

export const grantTaskApprovalDelegation = async (
  input: ManageTaskApprovalDelegationInput,
  requestContext?: RequestContext,
) => {
  validateObjectIds(input.projectId, input.delegatedUserId, input.actorId);

  const session = await mongoose.startSession();

  try {
    let createdDelegation = null;

    await session.withTransaction(async () => {
      const project = await Project.findById(input.projectId).session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      await authorizeProjectOwner(project.ownerId, input.actorId, session);

      const recipient = await User.findById(input.delegatedUserId)
        .select('role accountStatus employmentStatus email')
        .session(session);

      if (!recipient) {
        throw new Error('Delegation recipient not found.');
      }

      if (recipient.role !== UserRole.RESOURCE_MANAGER) {
        throw new Error(
          'Only RESOURCE_MANAGER accounts can receive task approval delegations.',
        );
      }

      if (
        recipient.accountStatus !== AccountStatus.ACTIVE ||
        recipient.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Delegation recipient must have an active account and active employment.',
        );
      }

      const existingDelegation = await TaskApprovalDelegation.findOne({
        projectId: project._id,
        delegatedUserId: recipient._id,
        revokedAt: null,
      }).session(session);

      if (existingDelegation) {
        throw new Error(
          'This user already has an active approval delegation for the project.',
        );
      }

      const [delegation] = await TaskApprovalDelegation.create(
        [
          {
            projectId: project._id,
            delegatedUserId: recipient._id,
            grantedBy: new mongoose.Types.ObjectId(input.actorId),
            grantedAt: new Date(),
            revokedAt: null,
            revokedBy: null,
            revocationReason: null,
          },
        ],
        { session },
      );

      if (!delegation) {
        throw new Error('Task approval delegation creation failed.');
      }

      await createActivityLog(
        {
          actorId: new mongoose.Types.ObjectId(input.actorId),
          action: ActivityAction.TASK_APPROVAL_DELEGATION_GRANTED,
          resourceType: 'PROJECT',
          resourceId: project._id,
          targetUserId: recipient._id,
          description: `Granted task approval delegation to ${recipient._id} for project ${project._id}.`,
          metadata: {
            delegationId: delegation._id.toString(),
            delegatedUserId: recipient._id.toString(),
          },
          ipAddress: requestContext?.ipAddress,
          userAgent: requestContext?.userAgent,
        },
        session,
      );

      const message = `You have been granted task approval authority for project ${project.name}.`;

      await createNotification(
        {
          recipientId: recipient._id,
          category: NotificationCategory.TASKS,
          eventType: NotificationEventType.TASK_APPROVAL_DELEGATION_GRANTED,
          title: 'Task approval delegation granted',
          message,
          entityType: 'PROJECT',
          entityId: project._id,
          actionUrl: `/projects/${project._id}`,
          idempotencyKey: `task-approval-delegation-granted:${delegation._id}`,
          email: recipient.email
            ? {
                recipientEmail: recipient.email,
                subject: 'Task approval delegation granted',
                template: 'task-approval-delegation-granted',
                payload: { text: message },
              }
            : undefined,
        },
        session,
      );

      createdDelegation = delegation;
    });

    if (!createdDelegation) {
      throw new Error('Task approval delegation grant failed.');
    }

    return createdDelegation;
  } catch (error: unknown) {
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      throw new Error(
        'This user already has an active approval delegation for the project.',
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
};

export const revokeTaskApprovalDelegation = async (
  input: ManageTaskApprovalDelegationInput & {
    revocationReason?: string;
  },
  requestContext?: RequestContext,
) => {
  validateObjectIds(input.projectId, input.delegatedUserId, input.actorId);

  const reason = input.revocationReason?.trim() ?? '';

  if (reason.length > 500) {
    throw new Error('Revocation reason cannot exceed 500 characters.');
  }

  const session = await mongoose.startSession();

  try {
    let revokedDelegation = null;

    await session.withTransaction(async () => {
      const project = await Project.findById(input.projectId).session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      await authorizeProjectOwner(project.ownerId, input.actorId, session);

      const delegation = await TaskApprovalDelegation.findOne({
        projectId: project._id,
        delegatedUserId: input.delegatedUserId,
        revokedAt: null,
      }).session(session);

      const recipient = await User.findById(input.delegatedUserId)
        .select('email')
        .session(session);

      if (!delegation) {
        throw new Error(
          'No active task approval delegation was found for this user and project.',
        );
      }

      delegation.revokedAt = new Date();
      delegation.revokedBy = new mongoose.Types.ObjectId(input.actorId);
      delegation.revocationReason = reason;

      await delegation.save({ session });

      await createActivityLog(
        {
          actorId: new mongoose.Types.ObjectId(input.actorId),
          action: ActivityAction.TASK_APPROVAL_DELEGATION_REVOKED,
          resourceType: 'PROJECT',
          resourceId: project._id,
          targetUserId: delegation.delegatedUserId,
          description: `Revoked task approval delegation from ${delegation.delegatedUserId} for project ${project._id}.`,
          metadata: {
            delegationId: delegation._id.toString(),
            revocationReason: reason,
          },
          ipAddress: requestContext?.ipAddress,
          userAgent: requestContext?.userAgent,
        },
        session,
      );

      const message = `Your task approval delegation for project ${project.name} has been revoked.`;

      await createNotification(
        {
          recipientId: delegation.delegatedUserId,
          category: NotificationCategory.TASKS,
          eventType: NotificationEventType.TASK_APPROVAL_DELEGATION_REVOKED,
          title: 'Task approval delegation revoked',
          message,
          entityType: 'PROJECT',
          entityId: project._id,
          actionUrl: `/projects/${project._id}`,
          idempotencyKey: `task-approval-delegation-revoked:${delegation._id}`,
          email: recipient?.email
            ? {
                recipientEmail: recipient.email,
                subject: 'Task approval delegation revoked',
                template: 'task-approval-delegation-revoked',
                payload: { text: message },
              }
            : undefined,
        },
        session,
      );

      revokedDelegation = delegation;
    });

    if (!revokedDelegation) {
      throw new Error('Task approval delegation revocation failed.');
    }

    return revokedDelegation;
  } finally {
    await session.endSession();
  }
};
