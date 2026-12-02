
import mongoose from 'mongoose';

import {
  UserRole,
  ManagerScope,
} from '../../users/models/user.model.js';

export interface ResourceAllocationActor {
  id: string;
  role: UserRole;
  departmentId: mongoose.Types.ObjectId | null;
  managerScope?: ManagerScope;
}

export interface ResourceAllocationTarget {
  departmentId: mongoose.Types.ObjectId;
}

export const authorizeResourceAllocation = (
  actor: ResourceAllocationActor,
  target: ResourceAllocationTarget,
): void => {
  switch (actor.role) {
    case UserRole.SUPER_ADMIN:
    case UserRole.ADMIN:
      return;

    case UserRole.RESOURCE_MANAGER:
      if (actor.managerScope === ManagerScope.CENTRAL) {
        if (actor.departmentId !== null) {
          throw new Error(
            'CENTRAL RESOURCE_MANAGER must not belong to a department.',
          );
        }

        return;
      }

      if (actor.managerScope === ManagerScope.DEPARTMENTAL) {
        if (!actor.departmentId) {
          throw new Error(
            'DEPARTMENTAL RESOURCE_MANAGER must belong to a department.',
          );
        }

        if (
          actor.departmentId.toString() !==
          target.departmentId.toString()
        ) {
          throw new Error(
            'DEPARTMENTAL RESOURCE_MANAGER can only manage allocations within their department.',
          );
        }

        return;
      }

      throw new Error(
        'RESOURCE_MANAGER must have a valid manager scope.',
      );

    default:
      throw new Error(
        'You are not authorised to manage resource allocations.',
      );
  }
};
