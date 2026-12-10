import mongoose from "mongoose";

import User from "../models/user.model.js";

import type { ListManagedAccountsInput } from "../validators/account-directory.validator.js";

interface DepartmentAccountProjection {
  _id: mongoose.Types.ObjectId;
  name: string;
  code: string;
}

const safeAccountFields = [
  "_id",
  "firstName",
  "lastName",
  "email",
  "employeeId",
  "role",
  "designation",
  "departmentId",
  "accountStatus",
  "employmentStatus",
  "mustChangePassword",
  "lastLoginAt",
  "createdAt",
  "updatedAt",
].join(" ");

const escapeRegularExpression = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const listManagedAccounts = async (
  input: ListManagedAccountsInput,
) => {
  const filter: Record<string, unknown> = {};

  if (input.role) {
    filter.role = input.role;
  }

  if (input.accountStatus) {
    filter.accountStatus = input.accountStatus;
  }

  if (input.employmentStatus) {
    filter.employmentStatus = input.employmentStatus;
  }

  if (input.search) {
    const searchExpression = new RegExp(
      escapeRegularExpression(input.search),
      "i",
    );

    filter.$or = [
      { firstName: searchExpression },
      { lastName: searchExpression },
      { email: searchExpression },
      { employeeId: searchExpression },
    ];
  }

  const skip = (input.page - 1) * input.limit;

  const [users, total] = await Promise.all([
    User.find(filter)
      .select(safeAccountFields)
      .populate<{
        departmentId: DepartmentAccountProjection | null;
      }>({
        path: "departmentId",
        select: "name code",
      })
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(input.limit)
      .lean(),

    User.countDocuments(filter),
  ]);

  const accounts = users.map((user) => {
    const department = user.departmentId;

    return {
      id: user._id.toString(),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      employeeId: user.employeeId,
      role: user.role,
      designation: user.designation,
      department: department
        ? {
            id: department._id.toString(),
            name: department.name,
            code: department.code,
          }
        : null,
      accountStatus: user.accountStatus,
      employmentStatus: user.employmentStatus,
      mustChangePassword: user.mustChangePassword ?? false,
      lastLoginAt: user.lastLoginAt ?? null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  });

  return {
    accounts,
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
