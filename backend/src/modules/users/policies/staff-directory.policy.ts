import mongoose from "mongoose";

import { UserRole, ManagerScope } from "../models/user.model.js";

export class StaffDirectoryAuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaffDirectoryAuthorizationError";
  }
}

export interface StaffDirectoryActor {
  id: string;
  role: UserRole;
  departmentId?: string | null;
  managerScope?: ManagerScope;
}

export interface StaffDirectoryScope {
  departmentId?: string;
}

export const authorizeStaffDirectory = (
  actor: StaffDirectoryActor,
  requestedDepartmentId?: string,
): StaffDirectoryScope => {
  if (
    requestedDepartmentId &&
    !mongoose.isValidObjectId(requestedDepartmentId)
  ) {
    throw new StaffDirectoryAuthorizationError(
      "A valid department ID is required.",
    );
  }

  if (actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.ADMIN) {
    return requestedDepartmentId ? { departmentId: requestedDepartmentId } : {};
  }

  if (actor.role === UserRole.RESOURCE_MANAGER) {
    if (actor.managerScope === ManagerScope.CENTRAL) {
      if (actor.departmentId) {
        throw new StaffDirectoryAuthorizationError(
          "Central Resource Managers must not belong to a department.",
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
        throw new StaffDirectoryAuthorizationError(
          "Departmental Resource Managers must belong to a valid department.",
        );
      }

      const ownDepartmentId = new mongoose.Types.ObjectId(
        actor.departmentId,
      ).toString();

      if (
        requestedDepartmentId &&
        requestedDepartmentId.toLowerCase() !== ownDepartmentId
      ) {
        throw new StaffDirectoryAuthorizationError(
          "You can only access the staff directory within your department.",
        );
      }

      return {
        departmentId: ownDepartmentId,
      };
    }

    throw new StaffDirectoryAuthorizationError(
      "Resource Manager must have a valid manager scope.",
    );
  }

  if (actor.role === UserRole.MINI_ADMIN) {
    if (!actor.departmentId || !mongoose.isValidObjectId(actor.departmentId)) {
      throw new StaffDirectoryAuthorizationError(
        "Mini Admin must belong to a valid department to access the staff directory.",
      );
    }

    const ownDepartmentId = new mongoose.Types.ObjectId(
      actor.departmentId,
    ).toString();

    if (
      requestedDepartmentId &&
      requestedDepartmentId.toLowerCase() !== ownDepartmentId
    ) {
      throw new StaffDirectoryAuthorizationError(
        "You can only access the staff directory within your department.",
      );
    }

    return {
      departmentId: ownDepartmentId,
    };
  }

  throw new StaffDirectoryAuthorizationError(
    "You are not authorized to access the staff directory.",
  );
};
