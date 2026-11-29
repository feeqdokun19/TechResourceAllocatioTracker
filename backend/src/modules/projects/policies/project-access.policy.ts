
import {
  UserRole,
  ManagerScope,
} from '../../users/models/user.model.js';

export interface ProjectAccessUser {
  id: string;
  role: UserRole;
  departmentId: string | null;
  managerScope?: ManagerScope;
}

export interface ProjectAccessResource {
  departmentId: string;
  ownerId: string;
  projectMembers: Array<{
    userId: string;
  }>;
}

export const canViewProject = (
  user: ProjectAccessUser,
  project: ProjectAccessResource,
): boolean => {
  switch (user.role) {
    case UserRole.SUPER_ADMIN:
    case UserRole.ADMIN:
      return true;

    case UserRole.RESOURCE_MANAGER:
      if (user.managerScope === ManagerScope.CENTRAL) {
        return true;
      }

      if (user.managerScope === ManagerScope.DEPARTMENTAL) {
        return (
          user.departmentId !== null &&
          user.departmentId === project.departmentId
        );
      }

      return false;

    case UserRole.DEVELOPER:
      return project.projectMembers.some(
        (member) => member.userId === user.id,
      );

    case UserRole.MINI_ADMIN:
    case UserRole.STAKEHOLDER:
      // Explicit delegated access and stakeholder grants
      // will be integrated in the next access-control stage.
      return false;

    default:
      return false;
  }
};
