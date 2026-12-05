import mongoose from "mongoose";

import Project from "../../projects/models/project.model.js";

import Task, {
  TaskPriority,
  TaskStatus,
} from "../../tasks/models/task.model.js";

import {
  ReportNotFoundError,
  type ReportActor,
} from "../policies/report-access.policy.js";

import { authorizeProjectReport } from "./report-access.service.js";

import type { ProjectTaskSummaryReportInput } from "../validators/report.validator.js";

interface ProjectTaskSummaryAggregation {
  total: Array<{ count: number }>;
  statuses: Array<{ _id: TaskStatus; count: number }>;
  priorities: Array<{ _id: TaskPriority; count: number }>;
  overdue: Array<{ count: number }>;
}

export const getProjectTaskSummaryReport = async (
  input: ProjectTaskSummaryReportInput,
  actor: ReportActor,
) => {
  await authorizeProjectReport(actor, input.projectId);

  const project = await Project.findById(input.projectId)
    .select("_id name code status")
    .lean();

  if (!project) {
    throw new ReportNotFoundError("Project not found.");
  }

  // Capture the UTC reporting date once so every metric uses the same boundary.
  const now = new Date();
  const asOfDate = now.toISOString().slice(0, 10);
  const startOfToday = new Date(`${asOfDate}T00:00:00.000Z`);

  const projectObjectId = new mongoose.Types.ObjectId(input.projectId);

  const [aggregation] = await Task.aggregate<ProjectTaskSummaryAggregation>([
    {
      $match: {
        projectId: projectObjectId,
      },
    },
    {
      $facet: {
        total: [{ $count: "count" }],

        statuses: [
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
            },
          },
        ],

        priorities: [
          {
            $group: {
              _id: "$priority",
              count: { $sum: 1 },
            },
          },
        ],

        overdue: [
          {
            $match: {
              status: { $ne: TaskStatus.DONE },
              dueDate: {
                $ne: null,
                $lt: startOfToday,
              },
            },
          },
          { $count: "count" },
        ],
      },
    },
  ]);

  const totalTasks = aggregation?.total[0]?.count ?? 0;

  const tasksByStatus = Object.fromEntries(
    Object.values(TaskStatus).map((status) => [status, 0]),
  ) as Record<TaskStatus, number>;

  for (const item of aggregation?.statuses ?? []) {
    tasksByStatus[item._id] = item.count;
  }

  const tasksByPriority = Object.fromEntries(
    Object.values(TaskPriority).map((priority) => [priority, 0]),
  ) as Record<TaskPriority, number>;

  for (const item of aggregation?.priorities ?? []) {
    tasksByPriority[item._id] = item.count;
  }

  const completedTasks = tasksByStatus[TaskStatus.DONE];

  return {
    asOfDate,
    project: {
      _id: project._id.toString(),
      name: project.name,
      code: project.code,
      status: project.status,
    },
    summary: {
      totalTasks,
      tasksByStatus,
      tasksByPriority,
      overdueTaskCount: aggregation?.overdue[0]?.count ?? 0,
      completionPercentage:
        totalTasks === 0
          ? 0
          : Math.round((completedTasks / totalTasks) * 1000) / 10,
    },
  };
};
