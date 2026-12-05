import mongoose from "mongoose";

import Department from "../../departments/models/department.model.js";
import ResourceAllocation, {
  ResourceAllocationStatus,
} from "../../resources/models/resource-allocation.model.js";
import { calculateMaximumConcurrentAllocation } from "../../resources/services/resource-capacity.service.js";
import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from "../../users/models/user.model.js";

import {
  authorizeDepartmentReport,
  type ReportActor,
} from "../policies/report-access.policy.js";

import type { EmployeeUtilisationReportInput } from "../validators/report.validator.js";

interface DepartmentReportProjection {
  _id: mongoose.Types.ObjectId;
  name: string;
  code: string;
}

interface AllocationReportEntry {
  userId: mongoose.Types.ObjectId;
  allocatedHours: number;
  startDate: Date;
  endDate: Date;
}

const safeEmployeeFields = [
  "_id",
  "firstName",
  "lastName",
  "employeeId",
  "designation",
  "departmentId",
  "weeklyCapacityHours",
].join(" ");

const escapeRegularExpression = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const listEmployeeUtilisationReport = async (
  input: EmployeeUtilisationReportInput,
  actor: ReportActor,
) => {
  const accessScope = authorizeDepartmentReport(actor, input.departmentId);

  const startDate = new Date(`${input.startDate}T00:00:00.000Z`);

  const endDate = new Date(`${input.endDate}T23:59:59.999Z`);

  const employeeFilter: Record<string, unknown> = {
    role: UserRole.DEVELOPER,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId: { $ne: null },
  };

  if (accessScope.departmentId) {
    employeeFilter.departmentId = new mongoose.Types.ObjectId(
      accessScope.departmentId,
    );
  }

  if (input.search) {
    const searchExpression = new RegExp(
      escapeRegularExpression(input.search),
      "i",
    );

    employeeFilter.$or = [
      { firstName: searchExpression },
      { lastName: searchExpression },
      { employeeId: searchExpression },
      { designation: searchExpression },
    ];
  }

  const skip = (input.page - 1) * input.limit;

  const [employees, total] = await Promise.all([
    User.find(employeeFilter)
      .select(safeEmployeeFields)
      .populate<{
        departmentId: DepartmentReportProjection | null;
      }>({
        path: "departmentId",
        model: Department,
        select: "name code",
      })
      .sort({ firstName: 1, lastName: 1, _id: 1 })
      .skip(skip)
      .limit(input.limit)
      .lean(),

    User.countDocuments(employeeFilter),
  ]);

  const employeeIds = employees.map((employee) => employee._id);

  const allocations: AllocationReportEntry[] =
    employeeIds.length > 0
      ? await ResourceAllocation.find({
          userId: { $in: employeeIds },
          status: ResourceAllocationStatus.ACTIVE,
          startDate: { $lte: endDate },
          endDate: { $gte: startDate },
        })
          .select("userId allocatedHours startDate endDate")
          .lean()
      : [];

  const allocationsByEmployee = new Map<string, AllocationReportEntry[]>();

  for (const allocation of allocations) {
    const employeeId = allocation.userId.toString();
    const employeeAllocations = allocationsByEmployee.get(employeeId) ?? [];

    employeeAllocations.push(allocation);
    allocationsByEmployee.set(employeeId, employeeAllocations);
  }

  const reportEmployees = employees.map((employee) => {
    const employeeId = employee._id.toString();
    const department = employee.departmentId;
    const weeklyCapacityHours = employee.weeklyCapacityHours;

    if (
      !Number.isFinite(weeklyCapacityHours) ||
      weeklyCapacityHours <= 0 ||
      weeklyCapacityHours > 168
    ) {
      throw new Error(
        `Employee ${employee.employeeId} has invalid weekly capacity.`,
      );
    }

    const maximumAllocatedHours = calculateMaximumConcurrentAllocation(
      allocationsByEmployee.get(employeeId) ?? [],
      startDate,
      endDate,
    );

    const minimumAvailableHours = weeklyCapacityHours - maximumAllocatedHours;

    const utilisationPercentage =
      Math.round((maximumAllocatedHours / weeklyCapacityHours) * 1000) / 10;

    return {
      _id: employeeId,
      employeeId: employee.employeeId,
      firstName: employee.firstName,
      lastName: employee.lastName,
      designation: employee.designation,
      department: department
        ? {
            _id: department._id.toString(),
            name: department.name,
            code: department.code,
          }
        : null,
      capacity: {
        weeklyCapacityHours,
        maximumAllocatedHours,
        minimumAvailableHours,
        utilisationPercentage,
        isOverallocated: minimumAvailableHours < 0,
      },
    };
  });

  return {
    period: {
      startDate: input.startDate,
      endDate: input.endDate,
      calculation: "PEAK_CONCURRENT_WEEKLY_ALLOCATION",
    },
    employees: reportEmployees,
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
