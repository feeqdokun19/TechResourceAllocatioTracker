import mongoose from 'mongoose';
import {
  UserRole,
  ManagerScope,
} from '../models/user.model.js';

export class ResourceProfileAuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ResourceProfileAuthorizationError';
  }
}

export interface ResourceProfileActor {
  id: string;
  role: UserRole;
  departmentId?: string | null;
  managerScope?: ManagerScope;
}

export interface ResourceProfileTarget {
  _id: mongoose.Types.ObjectId | string;
  departmentId?: mongoose.Types.ObjectId | string | null;
}

export type ResourceProfileAction = 'VIEW' | 'UPDATE';

export const authorizeResourceProfile = (
  actor: ResourceProfileActor,
  target: ResourceProfileTarget,
  _action: ResourceProfileAction,
): void => {
  const targetId = target._id.toString();
  const actorId = actor.id.toString();

  if (actor.role === UserRole.SUPER_ADMIN ||
      actor.role === UserRole.ADMIN) {
    return;
  }

  if (actor.role === UserRole.DEVELOPER) {
    if (actorId !== targetId) {
      throw new ResourceProfileAuthorizationError('You can only access your own professional profile');
    }
    return;
  }

  if (actor.role === UserRole.RESOURCE_MANAGER) {
    if (actor.managerScope === ManagerScope.CENTRAL) {
      if (actor.departmentId) {
        throw new ResourceProfileAuthorizationError('Central Resource Managers must not belong to a department');
      }

      return;
    }

    if (actor.managerScope === ManagerScope.DEPARTMENTAL) {
      if (!actor.departmentId) {
       throw new ResourceProfileAuthorizationError('Departmental Resource Manager must belong to a department');
      }

      if (!target.departmentId ||
          actor.departmentId.toString() !== target.departmentId.toString()) {
        throw new ResourceProfileAuthorizationError('You can only access profiles within your department');
      }
      return;
    }
  }

  throw new ResourceProfileAuthorizationError('You are not authorized to access professional profiles');
};