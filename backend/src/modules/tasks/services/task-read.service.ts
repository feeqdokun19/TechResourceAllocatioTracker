import mongoose from 'mongoose';

import User from '../../users/models/user.model.js';
import Project from '../../projects/models/project.model.js';

import {
  getProjectsForUser,
} from '../../projects/services/project.service.js';

import {
  canUserViewProject,
} from '../../projects/services/project-access.service.js';

import type {
  ProjectAccessUser,
} from '../../projects/policies/project-access.policy.js';

import Task from '../models/task.model.js';
import TaskAssignment from '../models/task-assignment.model.js';
import TaskAssignmentSubmission from '../models/task-assignment-submission.model.js';
import TaskStatusHistory from '../models/task-status-history.model.js';
import TaskAssignmentStatusHistory from '../models/task-assignment-status-history.model.js';

import type {
  TaskListQuery,
} from '../validators/task.validator.js';

export const getTasksForUser = async (
  actor: ProjectAccessUser,
  query: TaskListQuery,
) => {
  if (!mongoose.isValidObjectId(actor.id)) {
    throw new Error('Invalid user ID.');
  }

  const visibleProjects = await getProjectsForUser(actor);
  const visibleProjectIds = visibleProjects.map(
    (project) => project._id,
  );

  if (query.projectId) {
    const requestedProjectIsVisible = visibleProjectIds.some(
      (id) => id.toString() === query.projectId,
    );

    if (!requestedProjectIsVisible) {
      throw new Error('Project not found.');
    }
  }

  const projectIds = query.projectId
    ? [new mongoose.Types.ObjectId(query.projectId)]
    : visibleProjectIds;

  const filter: Record<string, unknown> = {
    projectId: { $in: projectIds },
  };

  if (query.status) {
    filter.status = query.status;
  }

  if (query.priority) {
    filter.priority = query.priority;
  }

  if (query.search) {
    const escapedSearch = query.search.replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&',
    );

    filter.$or = [
      { title: { $regex: escapedSearch, $options: 'i' } },
      { description: { $regex: escapedSearch, $options: 'i' } },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [tasks, total] = await Promise.all([
    Task.find(filter)
      .sort({ updatedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),

    Task.countDocuments(filter),
  ]);

  return {
    tasks,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};

export const getTaskDetailsForUser = async (
  taskId: string,
  userId: string,
) => {
  if (!mongoose.isValidObjectId(taskId)) {
    throw new Error('Invalid task ID.');
  }

  if (!mongoose.isValidObjectId(userId)) {
    throw new Error('Invalid user ID.');
  }

  const task = await Task.findById(taskId).lean();

  if (!task) {
    throw new Error('Task not found.');
  }

  const canViewProject = await canUserViewProject(
    userId,
    task.projectId.toString(),
  );

  if (!canViewProject) {
    throw new Error('Task not found.');
  }

  const [
    project,
    createdBy,
    assignments,
    taskStatusHistory,
  ] = await Promise.all([
    Project.findById(task.projectId)
      .select('name code status departmentId')
      .lean(),

    User.findById(task.createdBy)
      .select('firstName lastName role')
      .lean(),

    TaskAssignment.find({ taskId: task._id })
      .sort({ assignedAt: -1 })
      .populate({
        path: 'userId',
        select: 'firstName lastName role',
      })
      .populate({
        path: 'assignedBy',
        select: 'firstName lastName role',
      })
      .populate({
        path: 'unassignedBy',
        select: 'firstName lastName role',
      })
      .lean(),

    TaskStatusHistory.find({ taskId: task._id })
      .sort({ changedAt: -1 })
      .limit(100)
      .populate({
        path: 'changedBy',
        select: 'firstName lastName role',
      })
      .lean(),
  ]);

  const assignmentIds = assignments.map(
    (assignment) => assignment._id,
  );

  const [
    submissions,
    assignmentStatusHistory,
  ] = assignmentIds.length
    ? await Promise.all([
        TaskAssignmentSubmission.find({
          assignmentId: { $in: assignmentIds },
        })
          .sort({ submittedAt: -1 })
          .limit(200)
          .populate({
            path: 'submittedBy',
            select: 'firstName lastName role',
          })
          .populate({
            path: 'reviewedBy',
            select: 'firstName lastName role',
          })
          .lean(),

        TaskAssignmentStatusHistory.find({
          assignmentId: { $in: assignmentIds },
        })
          .sort({ changedAt: -1 })
          .limit(200)
          .populate({
            path: 'changedBy',
            select: 'firstName lastName role',
          })
          .lean(),
      ])
    : [[], []];

  return {
    ...task,
    project,
    createdBy,
    assignments,
    submissions,
    statusHistory: taskStatusHistory,
    assignmentStatusHistory,
  };
};
