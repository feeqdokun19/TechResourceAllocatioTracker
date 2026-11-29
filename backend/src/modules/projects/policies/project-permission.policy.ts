
import { UserRole } from '../../users/models/user.model.js';
import { ProjectPermission } from '../models/project-permission.model.js';

export const canManageProjectPermissions = (
  role: UserRole,
): boolean => {
  return (
    role === UserRole.SUPER_ADMIN ||
    role === UserRole.ADMIN
  );
};

export const isProjectPermissionAllowedForRecipient = (
  recipientRole: UserRole,
  permission: ProjectPermission,
): boolean => {
  if (recipientRole === UserRole.MINI_ADMIN) {
    return true;
  }

  if (recipientRole === UserRole.STAKEHOLDER) {
    return permission === ProjectPermission.VIEW_PROJECT;
  }

  return false;
};
