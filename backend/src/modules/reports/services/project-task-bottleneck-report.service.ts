import mongoose from "mongoose";

import Project from "../../projects/models/project.model.js";

import Task, { TaskStatus } from "../../tasks/models/task.model.js";

import TaskAssignment, {
  TaskAssignmentStatus,
} from "../../tasks/models/task-assignment.model.js";

import TaskAssignmentSubmission, {
  SubmissionReviewStatus,
} from "../../tasks/models/task-assignment-submission.model.js";

import User from "../../users/models/user.model.js";

import {
  ReportNotFoundError,
  type ReportActor,
} from "../policies/report-access.policy.js";

import { authorizeProjectReport } from "./report-access.service.js";

import type { ProjectTaskBottleneckReportInput } from "../validators/report.validator.js";

interface BottleneckSummary {
  affectedTaskCount: number;
  blockedTaskCount: number;
  overdueTaskCount: number;
  awaitingApprovalTaskCount: number;
  blockedAssignmentCount: number;
  rejectedAssignmentCount: number;
  pendingSubmissionReviewCount: number;
}

interface BottleneckAggregation {
  summary: BottleneckSummary[];
  details: Array<Record<string, unknown>>;
}

const EMPTY_SUMMARY: BottleneckSummary = {
  affectedTaskCount: 0,
  blockedTaskCount: 0,
  overdueTaskCount: 0,
  awaitingApprovalTaskCount: 0,
  blockedAssignmentCount: 0,
  rejectedAssignmentCount: 0,
  pendingSubmissionReviewCount: 0,
};

export const getProjectTaskBottleneckReport = async (
  input: ProjectTaskBottleneckReportInput,
  actor: ReportActor,
) => {
  await authorizeProjectReport(actor, input.projectId);

  const project = await Project.findById(input.projectId)
    .select("_id name code status")
    .lean();

  if (!project) {
    throw new ReportNotFoundError("Project not found.");
  }

  // Use one UTC date boundary for all overdue calculations in this report.
  const now = new Date();
  const asOfDate = now.toISOString().slice(0, 10);
  const startOfToday = new Date(`${asOfDate}T00:00:00.000Z`);

  const projectObjectId = new mongoose.Types.ObjectId(input.projectId);

  const skip = (input.page - 1) * input.limit;

  const [aggregation] = await Task.aggregate<BottleneckAggregation>([
    {
      $match: {
        projectId: projectObjectId,
      },
    },

    // Retrieve current assignments only. Historical unassigned records
    // must not contribute to assignment or submission bottleneck counts.
    {
      $lookup: {
        from: TaskAssignment.collection.name,
        let: { currentTaskId: "$_id" },
        pipeline: [
          {
            $match: {
              unassignedAt: null,
              $expr: {
                $eq: ["$taskId", "$$currentTaskId"],
              },
            },
          },
          {
            $project: {
              _id: 1,
              userId: 1,
              status: 1,
              assignedAt: 1,
              submittedAt: 1,
              rejectedAt: 1,
              rejectionReason: 1,
            },
          },
          {
            $lookup: {
              from: User.collection.name,
              localField: "userId",
              foreignField: "_id",
              pipeline: [
                {
                  $project: {
                    _id: 1,
                    firstName: 1,
                    lastName: 1,
                    employeeId: 1,
                    designation: 1,
                  },
                },
              ],
              as: "assignedUser",
            },
          },
          {
            $set: {
              assignedUser: {
                $arrayElemAt: ["$assignedUser", 0],
              },
            },
          },
          {
            $lookup: {
              from: TaskAssignmentSubmission.collection.name,
              let: {
                currentAssignmentId: "$_id",
                currentAssignmentStatus: "$status",
              },
              pipeline: [
                {
                  $match: {
                    reviewStatus: SubmissionReviewStatus.PENDING,
                    $expr: {
                      $and: [
                        {
                          $eq: ["$assignmentId", "$$currentAssignmentId"],
                        },
                        {
                          $eq: [
                            "$$currentAssignmentStatus",
                            TaskAssignmentStatus.SUBMITTED,
                          ],
                        },
                      ],
                    },
                  },
                },
                {
                  $project: {
                    _id: 1,
                    assignmentId: 1,
                    submittedAt: 1,
                    reviewStatus: 1,
                  },
                },
              ],
              as: "pendingSubmissions",
            },
          },
        ],
        as: "activeAssignments",
      },
    },

    // Calculate task-level and assignment-level bottleneck indicators.
    {
      $set: {
        isBlockedTask: {
          $eq: ["$status", TaskStatus.BLOCKED],
        },

        isOverdue: {
          $and: [
            { $ne: ["$status", TaskStatus.DONE] },
            { $ne: [{ $ifNull: ["$dueDate", null] }, null] },
            { $lt: ["$dueDate", startOfToday] },
          ],
        },

        isAwaitingApproval: {
          $eq: ["$status", TaskStatus.AWAITING_APPROVAL],
        },

        blockedAssignments: {
          $filter: {
            input: "$activeAssignments",
            as: "assignment",
            cond: {
              $eq: ["$$assignment.status", TaskAssignmentStatus.BLOCKED],
            },
          },
        },

        rejectedAssignments: {
          $filter: {
            input: "$activeAssignments",
            as: "assignment",
            cond: {
              $eq: ["$$assignment.status", TaskAssignmentStatus.REJECTED],
            },
          },
        },

        pendingSubmissionReviewCount: {
          $reduce: {
            input: "$activeAssignments",
            initialValue: 0,
            in: {
              $add: ["$$value", { $size: "$$this.pendingSubmissions" }],
            },
          },
        },
      },
    },

    {
      $set: {
        blockedAssignmentCount: {
          $size: "$blockedAssignments",
        },

        rejectedAssignmentCount: {
          $size: "$rejectedAssignments",
        },
      },
    },

    // Each affected task appears only once, regardless of how many
    // bottleneck reasons apply to it.
    {
      $set: {
        bottleneckReasons: {
          $concatArrays: [
            {
              $cond: ["$isBlockedTask", ["BLOCKED_TASK"], []],
            },
            {
              $cond: ["$isOverdue", ["OVERDUE"], []],
            },
            {
              $cond: ["$isAwaitingApproval", ["AWAITING_APPROVAL"], []],
            },
            {
              $cond: [
                { $gt: ["$blockedAssignmentCount", 0] },
                ["BLOCKED_ASSIGNMENT"],
                [],
              ],
            },
            {
              $cond: [
                { $gt: ["$rejectedAssignmentCount", 0] },
                ["REJECTED_ASSIGNMENT"],
                [],
              ],
            },
            {
              $cond: [
                { $gt: ["$pendingSubmissionReviewCount", 0] },
                ["PENDING_SUBMISSION_REVIEW"],
                [],
              ],
            },
          ],
        },
      },
    },

    {
      $set: {
        isAffected: {
          $gt: [{ $size: "$bottleneckReasons" }, 0],
        },
      },
    },

    // Summary is calculated across every project task before pagination.
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,

              affectedTaskCount: {
                $sum: { $cond: ["$isAffected", 1, 0] },
              },

              blockedTaskCount: {
                $sum: { $cond: ["$isBlockedTask", 1, 0] },
              },

              overdueTaskCount: {
                $sum: { $cond: ["$isOverdue", 1, 0] },
              },

              awaitingApprovalTaskCount: {
                $sum: { $cond: ["$isAwaitingApproval", 1, 0] },
              },

              blockedAssignmentCount: {
                $sum: "$blockedAssignmentCount",
              },

              rejectedAssignmentCount: {
                $sum: "$rejectedAssignmentCount",
              },

              pendingSubmissionReviewCount: {
                $sum: "$pendingSubmissionReviewCount",
              },
            },
          },
          {
            $project: {
              _id: 0,
              affectedTaskCount: 1,
              blockedTaskCount: 1,
              overdueTaskCount: 1,
              awaitingApprovalTaskCount: 1,
              blockedAssignmentCount: 1,
              rejectedAssignmentCount: 1,
              pendingSubmissionReviewCount: 1,
            },
          },
        ],

        details: [
          {
            $match: {
              isAffected: true,
            },
          },

          // Null due dates sort last.
          {
            $set: {
              dueDateSort: {
                $ifNull: ["$dueDate", new Date("9999-12-31T00:00:00.000Z")],
              },
            },
          },

          {
            $sort: {
              dueDateSort: 1,
              _id: 1,
            },
          },

          { $skip: skip },
          { $limit: input.limit },

          {
            $project: {
              _id: 1,
              parentTaskId: 1,
              title: 1,
              priority: 1,
              status: 1,
              dueDate: 1,
              bottleneckReasons: 1,

              assignments: {
                $map: {
                  input: {
                    $filter: {
                      input: "$activeAssignments",
                      as: "assignment",
                      cond: {
                        $or: [
                          {
                            $in: [
                              "$$assignment.status",
                              [
                                TaskAssignmentStatus.BLOCKED,
                                TaskAssignmentStatus.REJECTED,
                              ],
                            ],
                          },
                          {
                            $gt: [
                              {
                                $size: "$$assignment.pendingSubmissions",
                              },
                              0,
                            ],
                          },
                        ],
                      },
                    },
                  },
                  as: "assignment",
                  in: {
                    _id: "$$assignment._id",
                    status: "$$assignment.status",
                    assignedAt: "$$assignment.assignedAt",
                    submittedAt: "$$assignment.submittedAt",
                    rejectedAt: "$$assignment.rejectedAt",
                    rejectionReason: "$$assignment.rejectionReason",
                    employee: "$$assignment.assignedUser",
                    pendingSubmissions: "$$assignment.pendingSubmissions",
                  },
                },
              },
            },
          },
        ],
      },
    },
  ]);

  const summary = aggregation?.summary[0] ?? EMPTY_SUMMARY;
  const details = aggregation?.details ?? [];

  const totalPages = Math.ceil(summary.affectedTaskCount / input.limit);

  return {
    asOfDate,

    project: {
      _id: project._id.toString(),
      name: project.name,
      code: project.code,
      status: project.status,
    },

    summary,

    tasks: details,

    pagination: {
      page: input.page,
      limit: input.limit,
      totalItems: summary.affectedTaskCount,
      totalPages,
      hasNextPage: input.page < totalPages,
      hasPreviousPage: input.page > 1 && totalPages > 0,
    },
  };
};
