import mongoose from "mongoose";

import Department, {
  DepartmentStatus,
} from "../../departments/models/department.model.js";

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

import type { DepartmentUtilisationReportInput } from "../validators/report.validator.js";

interface DepartmentReportEntry {
  _id: mongoose.Types.ObjectId;
  name: string;
  code: string;
}

interface DepartmentEmployeeEntry {
  _id: mongoose.Types.ObjectId;
  employeeId: string;
  departmentId?: mongoose.Types.ObjectId | null;
  weeklyCapacityHours: number;
}

interface AllocationReportEntry {
  userId: mongoose.Types.ObjectId;
  allocatedHours: number;
  startDate: Date;
  endDate: Date;
}

interface DepartmentCapacityTotals {
  employeeCount: number;
  totalWeeklyCapacityHours: number;
  totalAllocatedHours: number;
  overallocatedEmployeeCount: number;
}

export const listDepartmentUtilisationReport = async (
  input: DepartmentUtilisationReportInput,
  actor: ReportActor,
) => {
  const accessScope = authorizeDepartmentReport(actor, input.departmentId);

  const startDate = new Date(`${input.startDate}T00:00:00.000Z`);
  const endDate = new Date(`${input.endDate}T23:59:59.999Z`);

  const departmentFilter: Record<string, unknown> = {
    status: DepartmentStatus.ACTIVE,
  };

  if (accessScope.departmentId) {
    departmentFilter._id = new mongoose.Types.ObjectId(
      accessScope.departmentId,
    );
  }

  const departments: DepartmentReportEntry[] = await Department.find(
    departmentFilter,
  )
    .select("_id name code")
    .sort({ name: 1, _id: 1 })
    .lean();

  const departmentIds = departments.map((department) => department._id);

  const employees: DepartmentEmployeeEntry[] =
    departmentIds.length > 0
      ? await User.find({
          role: UserRole.DEVELOPER,
          accountStatus: AccountStatus.ACTIVE,
          employmentStatus: EmploymentStatus.ACTIVE,
          departmentId: { $in: departmentIds },
        })
          .select("_id employeeId departmentId weeklyCapacityHours")
          .sort({ departmentId: 1, _id: 1 })
          .lean()
      : [];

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

  const totalsByDepartment = new Map<string, DepartmentCapacityTotals>();

  for (const department of departments) {
    totalsByDepartment.set(department._id.toString(), {
      employeeCount: 0,
      totalWeeklyCapacityHours: 0,
      totalAllocatedHours: 0,
      overallocatedEmployeeCount: 0,
    });
  }

  for (const employee of employees) {
    const employeeId = employee._id.toString();

    if (!employee.departmentId) {
      continue;
    }

    const departmentId = employee.departmentId.toString();
    const totals = totalsByDepartment.get(departmentId);

    if (!totals) {
      continue;
    }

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

    totals.employeeCount += 1;
    totals.totalWeeklyCapacityHours += weeklyCapacityHours;
    totals.totalAllocatedHours += maximumAllocatedHours;

    if (maximumAllocatedHours > weeklyCapacityHours) {
      totals.overallocatedEmployeeCount += 1;
    }
  }

  const reportDepartments = departments.map((department) => {
    const totals = totalsByDepartment.get(department._id.toString());

    if (!totals) {
      throw new Error("Department utilisation aggregation failed.");
    }

    const totalAvailableHours =
      totals.totalWeeklyCapacityHours - totals.totalAllocatedHours;

    const utilisationPercentage =
      totals.totalWeeklyCapacityHours > 0
        ? Math.round(
            (totals.totalAllocatedHours / totals.totalWeeklyCapacityHours) *
              1000,
          ) / 10
        : 0;

    return {
      _id: department._id.toString(),
      name: department.name,
      code: department.code,
      employeeCount: totals.employeeCount,
      capacity: {
        totalWeeklyCapacityHours: totals.totalWeeklyCapacityHours,
        totalAllocatedHours: totals.totalAllocatedHours,
        totalAvailableHours: totalAvailableHours,
        utilisationPercentage,
        overallocatedEmployeeCount: totals.overallocatedEmployeeCount,
      },
    };
  });

  return {
    period: {
      startDate: input.startDate,
      endDate: input.endDate,
      calculation: "SUM_OF_EMPLOYEE_PEAK_CONCURRENT_ALLOCATIONS",
    },
    departments: reportDepartments,
  };
};
