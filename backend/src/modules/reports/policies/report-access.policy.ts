import mongoose from "mongoose";

import { UserRole, ManagerScope } from "../../users/models/user.model.js";

export class ReportAuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReportAuthorizationError";
  }
}

export interface ReportActor {
  id: string;
  role: UserRole;
  departmentId?: string | null;
  managerScope?: ManagerScope;
}

export interface DepartmentReportScope {
  departmentId?: string;
}

export const authorizeDepartmentReport = (
  actor: ReportActor,
  requestedDepartmentId?: string,
): DepartmentReportScope => {
  if (
    requestedDepartmentId &&
    !mongoose.isValidObjectId(requestedDepartmentId)
  ) {
    throw new ReportAuthorizationError("A valid department ID is required.");
  }

  if (actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.ADMIN) {
    return requestedDepartmentId ? { departmentId: requestedDepartmentId } : {};
  }

  if (actor.role === UserRole.RESOURCE_MANAGER) {
    if (actor.managerScope === ManagerScope.CENTRAL) {
      if (actor.departmentId) {
        throw new ReportAuthorizationError(
          "CENTRAL RESOURCE_MANAGER must not belong to a department.",
        );
      }

      return requestedDepartmentId
        ? { departmentId: requestedDepartmentId }
        : {};
    }

    if (actor.managerScope === ManagerScope.DEPARTMENTAL) {
      if (
        !actor.departmentId ||
        !mongoose.isValidObjectId(actor.departmentId)
      ) {
        throw new ReportAuthorizationError(
          "DEPARTMENTAL RESOURCE_MANAGER must belong to a valid department.",
        );
      }

      if (
        requestedDepartmentId &&
        requestedDepartmentId.toLowerCase() !== actor.departmentId.toLowerCase()
      ) {
        throw new ReportAuthorizationError(
          "You can only access reports within your department.",
        );
      }

      return {
        departmentId: actor.departmentId,
      };
    }

    throw new ReportAuthorizationError(
      "RESOURCE_MANAGER must have a valid manager scope.",
    );
  }

  if (actor.role === UserRole.MINI_ADMIN) {
    if (!actor.departmentId || !mongoose.isValidObjectId(actor.departmentId)) {
      throw new ReportAuthorizationError(
        "MINI_ADMIN must belong to a valid department.",
      );
    }

    if (
      requestedDepartmentId &&
      requestedDepartmentId.toLowerCase() !== actor.departmentId.toLowerCase()
    ) {
      throw new ReportAuthorizationError(
        "You can only access reports within your department.",
      );
    }

    return {
      departmentId: actor.departmentId,
    };
  }

  throw new ReportAuthorizationError(
    "You are not authorized to access department reports.",
  );
};

export class ReportNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReportNotFoundError";
  }
}
