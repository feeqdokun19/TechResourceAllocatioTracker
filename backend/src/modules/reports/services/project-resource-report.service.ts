import mongoose from "mongoose";

import Project from "../../projects/models/project.model.js";

import ResourceAllocation, {
  ResourceAllocationStatus,
} from "../../resources/models/resource-allocation.model.js";

import { calculateMaximumConcurrentAllocation } from "../../resources/services/resource-capacity.service.js";

import User from "../../users/models/user.model.js";

import {
  ReportNotFoundError,
  type ReportActor,
} from "../policies/report-access.policy.js";

import { authorizeProjectReport } from "./report-access.service.js";

import type { ProjectResourceReportInput } from "../validators/report.validator.js";

interface ProjectAllocationReportEntry {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  allocatedHours: number;
  startDate: Date;
  endDate: Date;
  status: ResourceAllocationStatus;
}

const employeeReportFields = [
  "_id",
  "employeeId",
  "firstName",
  "lastName",
  "designation",
  "accountStatus",
  "employmentStatus",
  "weeklyCapacityHours",
].join(" ");

export const getProjectResourceReport = async (
  input: ProjectResourceReportInput,
  actor: ReportActor,
) => {
  await authorizeProjectReport(actor, input.projectId);

  const project = await Project.findById(input.projectId)
    .select("_id name code status")
    .lean();

  if (!project) {
    throw new ReportNotFoundError("Project not found.");
  }

  const startDate = new Date(`${input.startDate}T00:00:00.000Z`);
  const endDate = new Date(`${input.endDate}T23:59:59.999Z`);

  const allocations: ProjectAllocationReportEntry[] =
    await ResourceAllocation.find({
      projectId: new mongoose.Types.ObjectId(input.projectId),
      status: ResourceAllocationStatus.ACTIVE,
      startDate: { $lte: endDate },
      endDate: { $gte: startDate },
    })
      .select("_id userId allocatedHours startDate endDate status")
      .sort({ userId: 1, startDate: 1, endDate: 1, _id: 1 })
      .lean();

  const employeeIds = [
    ...new Map(
      allocations.map((allocation) => [
        allocation.userId.toString(),
        allocation.userId,
      ]),
    ).values(),
  ];

  const employees =
    employeeIds.length > 0
      ? await User.find({ _id: { $in: employeeIds } })
          .select(employeeReportFields)
          .lean()
      : [];

  const employeesById = new Map(
    employees.map((employee) => [employee._id.toString(), employee]),
  );

  const allocationsByEmployee = new Map<
    string,
    ProjectAllocationReportEntry[]
  >();

  for (const allocation of allocations) {
    const employeeId = allocation.userId.toString();

    if (!employeesById.has(employeeId)) {
      continue;
    }

    const employeeAllocations = allocationsByEmployee.get(employeeId) ?? [];

    employeeAllocations.push(allocation);
    allocationsByEmployee.set(employeeId, employeeAllocations);
  }

  const resources = [...allocationsByEmployee.entries()]
    .map(([employeeId, employeeAllocations]) => {
      const employee = employeesById.get(employeeId);

      if (!employee) {
        return null;
      }

      const peakConcurrentWeeklyAllocatedHours =
        calculateMaximumConcurrentAllocation(
          employeeAllocations,
          startDate,
          endDate,
        );

      return {
        employee: {
          _id: employee._id.toString(),
          employeeId: employee.employeeId,
          firstName: employee.firstName,
          lastName: employee.lastName,
          designation: employee.designation,
          accountStatus: employee.accountStatus,
          employmentStatus: employee.employmentStatus,
        },
        weeklyCapacityHours: employee.weeklyCapacityHours,
        peakConcurrentWeeklyAllocatedHours,
        allocations: employeeAllocations.map((allocation) => ({
          _id: allocation._id.toString(),
          allocatedHours: allocation.allocatedHours,
          startDate: allocation.startDate.toISOString().slice(0, 10),
          endDate: allocation.endDate.toISOString().slice(0, 10),
          status: allocation.status,
        })),
      };
    })
    .filter((resource) => resource !== null)
    .sort((a, b) => {
      const lastNameComparison = a.employee.lastName.localeCompare(
        b.employee.lastName,
      );

      if (lastNameComparison !== 0) {
        return lastNameComparison;
      }

      return a.employee.firstName.localeCompare(b.employee.firstName);
    });

  return {
    period: {
      startDate: input.startDate,
      endDate: input.endDate,
      calculation: "SUM_OF_EMPLOYEE_PEAK_CONCURRENT_PROJECT_ALLOCATIONS",
    },
    project: {
      _id: project._id.toString(),
      name: project.name,
      code: project.code,
      status: project.status,
    },
    summary: {
      resourceCount: resources.length,
      activeAllocationCount: resources.reduce(
        (total, resource) => total + resource.allocations.length,
        0,
      ),
      totalPeakConcurrentWeeklyHours: resources.reduce(
        (total, resource) =>
          total + resource.peakConcurrentWeeklyAllocatedHours,
        0,
      ),
    },
    resources,
  };
};
