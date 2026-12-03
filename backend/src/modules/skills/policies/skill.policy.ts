
import mongoose from 'mongoose';

import {
  ManagerScope,
  UserRole,
} from '../../users/models/user.model.js';

export class SkillAuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SkillAuthorizationError';
  }
}

export interface SkillActor {
  id: string;
  role: UserRole;
  departmentId?: string | null;
  managerScope?: ManagerScope;
}

export interface SkillTarget {
  _id: mongoose.Types.ObjectId | string;
  departmentId?: mongoose.Types.ObjectId | string | null;
}

export type SkillAction =
  | 'MANAGE_CATALOGUE'
  | 'VIEW'
  | 'MANAGE'
  | 'VERIFY';

const isEmployeeRole = (role: UserRole): boolean =>
  role === UserRole.DEVELOPER ||
  role === UserRole.MINI_ADMIN ||
  role === UserRole.ADMIN ||
  role === UserRole.SUPER_ADMIN ||
  role === UserRole.RESOURCE_MANAGER;

export const authorizeSkillAction = (
  actor: SkillActor,
  target: SkillTarget | null,
  action: SkillAction,
): void => {
  if (action === 'MANAGE_CATALOGUE') {
    if (
      actor.role === UserRole.SUPER_ADMIN ||
      actor.role === UserRole.ADMIN
    ) {
      return;
    }

    if (
      actor.role === UserRole.RESOURCE_MANAGER &&
      actor.managerScope === ManagerScope.CENTRAL &&
      !actor.departmentId
    ) {
      return;
    }

    throw new SkillAuthorizationError(
      'You are not authorized to manage the skill catalogue.',
    );
  }

  if (!target) {
    throw new SkillAuthorizationError(
      'A target employee is required for this skill action.',
    );
  }

  const actorId = actor.id.toString();
  const targetId = target._id.toString();

  if (
    actor.role === UserRole.SUPER_ADMIN ||
    actor.role === UserRole.ADMIN
  ) {
    if (action === 'VERIFY' && actorId === targetId) {
      throw new SkillAuthorizationError(
        'You cannot verify or reject your own skills.',
      );
    }

    return;
  }

  if (actor.role === UserRole.RESOURCE_MANAGER) {
    if (actor.managerScope === ManagerScope.CENTRAL) {
      if (actor.departmentId) {
        throw new SkillAuthorizationError(
          'Central Resource Managers must not belong to a department.',
        );
      }

      if (action === 'VERIFY' && actorId === targetId) {
        throw new SkillAuthorizationError(
          'You cannot verify or reject your own skills.',
        );
      }

      return;
    }

    if (actor.managerScope === ManagerScope.DEPARTMENTAL) {
      if (!actor.departmentId) {
        throw new SkillAuthorizationError(
          'Departmental Resource Managers must belong to a department.',
        );
      }

      if (
        !target.departmentId ||
        actor.departmentId.toString() !==
          target.departmentId.toString()
      ) {
        throw new SkillAuthorizationError(
          'You can only manage skills within your department.',
        );
      }

      if (action === 'VERIFY' && actorId === targetId) {
        throw new SkillAuthorizationError(
          'You cannot verify or reject your own skills.',
        );
      }

      return;
    }

    throw new SkillAuthorizationError(
      'Resource Manager must have a valid management scope.',
    );
  }

  if (
    (actor.role === UserRole.DEVELOPER ||
      actor.role === UserRole.MINI_ADMIN) &&
    isEmployeeRole(actor.role)
  ) {
    if (action === 'VIEW' || action === 'MANAGE') {
      if (actorId === targetId) {
        return;
      }

      throw new SkillAuthorizationError(
        'You can only access and manage your own skills.',
      );
    }

    throw new SkillAuthorizationError(
      'You are not authorized to verify or reject employee skills.',
    );
  }

  throw new SkillAuthorizationError(
    'You are not authorized to access employee skills.',
  );
};
