import mongoose from "mongoose";

import User, { AccountStatus } from "../models/user.model.js";

import type { ListStaffDirectoryInput } from "../validators/staff-directory.validator.js";

import {
  authorizeStaffDirectory,
  type StaffDirectoryActor,
} from "../policies/staff-directory.policy.js";

interface DepartmentDirectoryProjection {
  _id: mongoose.Types.ObjectId;
  name: string;
  code: string;
}

const safeStaffDirectoryFields = [
  "_id",
  "firstName",
  "lastName",
  "employeeId",
  "role",
  "designation",
  "departmentId",
  "employmentStatus",
  "availabilityStatus",
  "weeklyCapacityHours",
].join(" ");

const escapeRegularExpression = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const listStaffDirectory = async (
  input: ListStaffDirectoryInput,
  actor: StaffDirectoryActor,
) => {
  const accessScope = authorizeStaffDirectory(actor, input.departmentId);

  const filter: Record<string, unknown> = {
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: input.employmentStatus,
  };

  if (accessScope.departmentId) {
    filter.departmentId = new mongoose.Types.ObjectId(accessScope.departmentId);
  }

  if (input.role) {
    filter.role = input.role;
  }

  if (input.availabilityStatus) {
    filter.availabilityStatus = input.availabilityStatus;
  }

  if (input.search) {
    const searchExpression = new RegExp(
      escapeRegularExpression(input.search),
      "i",
    );

    filter.$or = [
      { firstName: searchExpression },
      { lastName: searchExpression },
      { employeeId: searchExpression },
      { designation: searchExpression },
    ];
  }

  const skip = (input.page - 1) * input.limit;

  const [employees, total] = await Promise.all([
    User.find(filter)
      .select(safeStaffDirectoryFields)
      .populate<{
        departmentId: DepartmentDirectoryProjection | null;
      }>({
        path: "departmentId",
        select: "name code",
      })
      .sort({ firstName: 1, lastName: 1, _id: 1 })
      .skip(skip)
      .limit(input.limit)
      .lean(),

    User.countDocuments(filter),
  ]);

  const directoryEmployees = employees.map((employee) => {
    const department = employee.departmentId;

    return {
      _id: employee._id.toString(),
      firstName: employee.firstName,
      lastName: employee.lastName,
      employeeId: employee.employeeId,
      role: employee.role,
      designation: employee.designation,
      department: department
        ? {
            _id: department._id.toString(),
            name: department.name,
            code: department.code,
          }
        : null,
      employmentStatus: employee.employmentStatus,
      availabilityStatus: employee.availabilityStatus,
      weeklyCapacityHours: employee.weeklyCapacityHours,
    };
  });

  return {
    employees: directoryEmployees,
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.ceil(total / input.limit),
      hasNextPage: input.page * input.limit < total,
      hasPreviousPage: input.page > 1,
    },
  };
};
