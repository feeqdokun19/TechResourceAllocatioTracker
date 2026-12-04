import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../users/models/user.model.js';

import Project, { ProjectStatus } from '../../projects/models/project.model.js';

import ProjectPermissionModel, {
  ProjectPermission,
} from '../../projects/models/project-permission.model.js';

import TaskAssignment, {
  TaskAssignmentStatus,
} from '../models/task-assignment.model.js';

import TaskAssignmentStatusHistory from '../models/task-assignment-status-history.model.js';

import TaskStatusHistory from '../models/task-status-history.model.js';

import TaskAssignmentSubmission, {
  SubmissionReviewStatus,
} from '../models/task-assignment-submission.model.js';

import Task, {
  TaskPriority,
  TaskStatus,
  type ITask,
} from '../models/task.model.js';

import { ActivityAction } from '../../audit/models/activity-log.model.js';

import { createActivityLog } from '../../audit/services/activity-log.service.js';

import { createNotification } from '../../notifications/services/notification.service.js';

import {
  NotificationCategory,
  NotificationEventType,
} from '../../notifications/models/notification.model.js';

export interface CreateTaskInput {
  projectId: string;
  parentTaskId?: string | null;
  title: string;
  description?: string;
  priority?: TaskPriority;
  estimatedHours?: number | null;
  dueDate?: Date | null;
}

export interface AssignDeveloperToTaskInput {
  taskId: string;
  developerId: string;
  estimatedHours?: number | null;
}

export const createTask = async (input: CreateTaskInput, actorId: string) => {
  // Validate the supplied IDs.
  if (!mongoose.isValidObjectId(actorId)) {
    throw new Error('Invalid task creator ID.');
  }

  if (!mongoose.isValidObjectId(input.projectId)) {
    throw new Error('Invalid project ID.');
  }

  if (input.parentTaskId && !mongoose.isValidObjectId(input.parentTaskId)) {
    throw new Error('Invalid parent task ID.');
  }

  const session = await mongoose.startSession();

  try {
    let createdTask: ITask | null = null;

    await session.withTransaction(async () => {
      // Always retrieve the actor's actual role and status from the database.
      const actor = await User.findById(actorId)
        .select('role accountStatus employmentStatus')
        .session(session);

      if (!actor) {
        throw new Error('Task creator not found.');
      }

      if (
        actor.accountStatus !== AccountStatus.ACTIVE ||
        actor.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Only users with active accounts and employment can create tasks.',
        );
      }

      // Load the target project.
      const project = await Project.findById(input.projectId)
        .select('ownerId status')
        .session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      // Enforce project status restrictions.
      if (
        project.status !== ProjectStatus.PLANNING &&
        project.status !== ProjectStatus.ACTIVE
      ) {
        throw new Error(
          'Tasks can only be created in PLANNING or ACTIVE projects.',
        );
      }

      // Enforce role-based task creation authorization.
      switch (actor.role) {
        case UserRole.SUPER_ADMIN:
        case UserRole.ADMIN:
          // These roles may create tasks in eligible projects.
          break;

        case UserRole.RESOURCE_MANAGER:
          if (project.ownerId.toString() !== actor._id.toString()) {
            throw new Error(
              'Resource Managers can only create tasks for projects they own.',
            );
          }
          break;

        case UserRole.MINI_ADMIN: {
          // MINI_ADMIN must have both active permissions.
          const activePermissions = await ProjectPermissionModel.find({
            projectId: project._id,
            userId: actor._id,
            permission: {
              $in: [
                ProjectPermission.VIEW_PROJECT,
                ProjectPermission.MANAGE_TASKS,
              ],
            },
            revokedAt: null,
          })
            .select('permission')
            .session(session)
            .lean();

          const permissionSet = new Set(
            activePermissions.map((item) => item.permission),
          );

          if (
            !permissionSet.has(ProjectPermission.VIEW_PROJECT) ||
            !permissionSet.has(ProjectPermission.MANAGE_TASKS)
          ) {
            throw new Error(
              'MINI_ADMIN requires active VIEW_PROJECT and MANAGE_TASKS permissions to create tasks.',
            );
          }
          break;
        }

        default:
          throw new Error('You are not authorized to create tasks.');
      }

      // If a parent task is supplied, it must belong to this project.
      if (input.parentTaskId) {
        const parentTask = await Task.findOne({
          _id: input.parentTaskId,
          projectId: project._id,
        })
          .select('_id')
          .session(session);

        if (!parentTask) {
          throw new Error(
            'Parent task does not exist in the selected project.',
          );
        }
      }

      // Create the task. No developer is automatically assigned.
      const task = new Task({
        projectId: project._id,
        parentTaskId: input.parentTaskId
          ? new mongoose.Types.ObjectId(input.parentTaskId)
          : null,
        title: input.title,
        description: input.description ?? '',
        createdBy: actor._id,
        priority: input.priority ?? TaskPriority.MEDIUM,
        status: TaskStatus.TODO,
        estimatedHours: input.estimatedHours ?? null,
        dueDate: input.dueDate ?? null,
        completedAt: null,
      });

      await task.save({ session });

      // Record the creation in the same transaction.
      await createActivityLog(
        {
          actorId: actor._id,
          action: ActivityAction.TASK_CREATED,
          resourceType: 'TASK',
          resourceId: task._id,
          description: `Created task: ${task.title}`,
          metadata: {
            projectId: project._id.toString(),
            parentTaskId: task.parentTaskId?.toString() ?? null,
            priority: task.priority,
            status: task.status,
          },
        },
        session,
      );

      createdTask = task;
    });

    if (!createdTask) {
      throw new Error('Task creation failed.');
    }

    return createdTask;
  } finally {
    await session.endSession();
  }
};

export const assignDeveloperToTask = async (
  input: AssignDeveloperToTaskInput,
  actorId: string,
) => {
  // Validate supplied IDs.
  if (!mongoose.isValidObjectId(actorId)) {
    throw new Error('Invalid assigning user ID.');
  }

  if (!mongoose.isValidObjectId(input.taskId)) {
    throw new Error('Invalid task ID.');
  }

  if (!mongoose.isValidObjectId(input.developerId)) {
    throw new Error('Invalid developer ID.');
  }

  const session = await mongoose.startSession();

  try {
    let createdAssignment: InstanceType<typeof TaskAssignment> | null = null;

    await session.withTransaction(async () => {
      // Retrieve the assigning user's actual role and status.
      const actor = await User.findById(actorId)
        .select('role accountStatus employmentStatus')
        .session(session);

      if (!actor) {
        throw new Error('Assigning user not found.');
      }

      if (
        actor.accountStatus !== AccountStatus.ACTIVE ||
        actor.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Only users with active accounts and employment can assign tasks.',
        );
      }

      // Retrieve the task.
      const task = await Task.findById(input.taskId)
        .select('projectId title status')
        .session(session);

      if (!task) {
        throw new Error('Task not found.');
      }

      // Only TODO tasks can receive new assignments.
      if (task.status !== TaskStatus.TODO) {
        throw new Error(
          'Developers can only be assigned to tasks with TODO status.',
        );
      }

      // Retrieve the project and its existing members.
      const project = await Project.findById(task.projectId)
        .select('ownerId status projectMembers name')
        .session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      // Assignments are permitted during preparation and execution.
      if (
        project.status !== ProjectStatus.PLANNING &&
        project.status !== ProjectStatus.ACTIVE
      ) {
        throw new Error(
          'Developers can only be assigned in PLANNING or ACTIVE projects.',
        );
      }

      // Verify the assigning user's authority.
      switch (actor.role) {
        case UserRole.SUPER_ADMIN:
        case UserRole.ADMIN:
          break;

        case UserRole.RESOURCE_MANAGER:
          if (project.ownerId.toString() !== actor._id.toString()) {
            throw new Error(
              'Resource Managers can only assign developers to projects they own.',
            );
          }
          break;

        case UserRole.MINI_ADMIN: {
          const activePermissions = await ProjectPermissionModel.find({
            projectId: project._id,
            userId: actor._id,
            permission: {
              $in: [
                ProjectPermission.VIEW_PROJECT,
                ProjectPermission.MANAGE_TASKS,
              ],
            },
            revokedAt: null,
          })
            .select('permission')
            .session(session)
            .lean();

          const permissionSet = new Set(
            activePermissions.map((item) => item.permission),
          );

          if (
            !permissionSet.has(ProjectPermission.VIEW_PROJECT) ||
            !permissionSet.has(ProjectPermission.MANAGE_TASKS)
          ) {
            throw new Error(
              'MINI_ADMIN requires active VIEW_PROJECT and MANAGE_TASKS permissions to assign developers.',
            );
          }
          break;
        }

        default:
          throw new Error(
            'You are not authorized to assign developers to tasks.',
          );
      }

      // Retrieve and verify the target developer.
      const developer = await User.findById(input.developerId)
        .select('role accountStatus employmentStatus email')
        .session(session);

      if (!developer) {
        throw new Error('Developer not found.');
      }

      if (developer.role !== UserRole.DEVELOPER) {
        throw new Error('Only users with the DEVELOPER role can be assigned.');
      }

      if (
        developer.accountStatus !== AccountStatus.ACTIVE ||
        developer.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'The developer must have an active account and active employment.',
        );
      }

      // The developer must already be a member of this project.
      const isProjectMember = project.projectMembers.some(
        (member) => member.userId.toString() === developer._id.toString(),
      );

      if (!isProjectMember) {
        throw new Error(
          'The developer must be a member of the project before assignment.',
        );
      }

      // Create the assignment without changing project membership
      // or resource allocation.
      const assignment = new TaskAssignment({
        taskId: task._id,
        userId: developer._id,
        assignedBy: actor._id,
        status: TaskAssignmentStatus.ASSIGNED,
        estimatedHours: input.estimatedHours ?? null,
        actualHours: 0,
        assignedAt: new Date(),
        submittedAt: null,
        completedAt: null,
        rejectionReason: null,
        rejectedAt: null,
        unassignedAt: null,
        unassignedBy: null,
        unassignmentReason: null,
      });

      await assignment.save({ session });

      // Record the assignment in the same transaction.
      await createActivityLog(
        {
          actorId: actor._id,
          action: ActivityAction.TASK_ASSIGNMENT_CREATED,
          resourceType: 'TASK_ASSIGNMENT',
          resourceId: assignment._id,
          targetUserId: developer._id,
          description: `Assigned a developer to task: ${task.title}`,
          metadata: {
            taskId: task._id.toString(),
            projectId: project._id.toString(),
            developerId: developer._id.toString(),
            estimatedHours: assignment.estimatedHours,
            status: assignment.status,
          },
        },
        session,
      );

      const message = `You have been assigned to the task "${task.title}" in project "${project.name}".`;

      await createNotification(
        {
          recipientId: developer._id,
          category: NotificationCategory.TASKS,
          eventType: NotificationEventType.TASK_ASSIGNMENT_CREATED,
          title: 'New task assignment',
          message,
          entityType: 'TASK_ASSIGNMENT',
          entityId: assignment._id,
          actionUrl: `/tasks/${task._id}`,
          metadata: {
            taskId: task._id.toString(),
            projectId: project._id.toString(),
            assignmentId: assignment._id.toString(),
          },
          idempotencyKey: `task-assignment-created:${assignment._id}`,
          email: developer.email
            ? {
                recipientEmail: developer.email,
                subject: 'You have been assigned a task',
                template: 'task-assignment-created',
                payload: { text: message },
              }
            : undefined,
        },
        session,
      );

      createdAssignment = assignment;
    });

    if (!createdAssignment) {
      throw new Error('Task assignment failed.');
    }

    return createdAssignment;
  } catch (error: unknown) {
    // Convert duplicate active-assignment index errors into a clear message.
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    ) {
      throw new Error(
        'This developer already has an active assignment for this task.',
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
};

export interface UnassignDeveloperFromTaskInput {
  assignmentId: string;
  reason: string;
}

export const unassignDeveloperFromTask = async (
  input: UnassignDeveloperFromTaskInput,
  actorId: string,
) => {
  if (!mongoose.isValidObjectId(actorId)) {
    throw new Error('Invalid unassigning user ID.');
  }

  if (!mongoose.isValidObjectId(input.assignmentId)) {
    throw new Error('Invalid task assignment ID.');
  }

  const reason = input.reason?.trim();

  if (!reason || reason.length > 500) {
    throw new Error(
      'Unassignment reason is required and must not exceed 500 characters.',
    );
  }

  const session = await mongoose.startSession();

  try {
    let updatedAssignment: InstanceType<typeof TaskAssignment> | null = null;

    await session.withTransaction(async () => {
      const actor = await User.findById(actorId)
        .select('role accountStatus employmentStatus')
        .session(session);

      if (!actor) {
        throw new Error('Unassigning user not found.');
      }

      if (
        actor.accountStatus !== AccountStatus.ACTIVE ||
        actor.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Only users with active accounts and employment can unassign developers.',
        );
      }

      const assignment = await TaskAssignment.findById(
        input.assignmentId,
      ).session(session);

      if (!assignment) {
        throw new Error('Task assignment not found.');
      }

      if (assignment.unassignedAt) {
        throw new Error('This task assignment has already been unassigned.');
      }

      const task = await Task.findById(assignment.taskId)
        .select('title status projectId')
        .session(session);

      if (!task) {
        throw new Error('Task not found.');
      }

      const project = await Project.findById(task.projectId)
        .select('ownerId name')
        .session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      const developer = await User.findById(assignment.userId)
        .select('email')
        .session(session);

      if (!developer) {
        throw new Error('Assigned developer not found.');
      }

      switch (actor.role) {
        case UserRole.SUPER_ADMIN:
        case UserRole.ADMIN:
          break;

        case UserRole.RESOURCE_MANAGER:
          if (project.ownerId.toString() !== actor._id.toString()) {
            throw new Error(
              'Resource Managers can only unassign developers from projects they own.',
            );
          }
          break;

        case UserRole.MINI_ADMIN: {
          const activePermissions = await ProjectPermissionModel.find({
            projectId: project._id,
            userId: actor._id,
            permission: {
              $in: [
                ProjectPermission.VIEW_PROJECT,
                ProjectPermission.MANAGE_TASKS,
              ],
            },
            revokedAt: null,
          })
            .select('permission')
            .session(session)
            .lean();

          const permissionSet = new Set(
            activePermissions.map((item) => item.permission),
          );

          if (
            !permissionSet.has(ProjectPermission.VIEW_PROJECT) ||
            !permissionSet.has(ProjectPermission.MANAGE_TASKS)
          ) {
            throw new Error(
              'MINI_ADMIN requires active VIEW_PROJECT and MANAGE_TASKS permissions to unassign developers.',
            );
          }
          break;
        }

        default:
          throw new Error(
            'You are not authorized to unassign developers from tasks.',
          );
      }

      const unassignedAt = new Date();

      assignment.unassignedAt = unassignedAt;
      assignment.unassignedBy = actor._id;
      assignment.unassignmentReason = reason;

      await assignment.save({ session });

      await createActivityLog(
        {
          actorId: actor._id,
          action: ActivityAction.TASK_ASSIGNMENT_UNASSIGNED,
          resourceType: 'TASK_ASSIGNMENT',
          resourceId: assignment._id,
          targetUserId: assignment.userId,
          description: `Unassigned a developer from task: ${task.title}`,
          metadata: {
            taskId: task._id.toString(),
            projectId: project._id.toString(),
            developerId: assignment.userId.toString(),
            previousAssignmentStatus: assignment.status,
            unassignedAt: unassignedAt.toISOString(),
            reason,
          },
        },
        session,
      );

      const message = `You have been unassigned from the task "${task.title}" in project "${project.name}". Reason: ${reason}`;

      await createNotification(
        {
          recipientId: assignment.userId,
          category: NotificationCategory.TASKS,
          eventType: NotificationEventType.TASK_ASSIGNMENT_UNASSIGNED,
          title: 'Task assignment removed',
          message,
          entityType: 'TASK_ASSIGNMENT',
          entityId: assignment._id,
          actionUrl: `/tasks/${task._id}`,
          metadata: {
            taskId: task._id.toString(),
            projectId: project._id.toString(),
            assignmentId: assignment._id.toString(),
            reason,
          },
          idempotencyKey: `task-assignment-unassigned:${assignment._id}`,
          email: developer.email
            ? {
                recipientEmail: developer.email,
                subject: 'You have been unassigned from a task',
                template: 'task-assignment-unassigned',
                payload: { text: message },
              }
            : undefined,
        },
        session,
      );

      updatedAssignment = assignment;
    });

    if (!updatedAssignment) {
      throw new Error('Task unassignment failed.');
    }

    return updatedAssignment;
  } finally {
    await session.endSession();
  }
};

export interface SubmitTaskAssignmentInput {
  assignmentId: string;
  completionNote: string;
  evidenceLinks: string[];
}

export interface UpdateTaskAssignmentStatusInput {
  assignmentId: string;
  status: TaskAssignmentStatus.IN_PROGRESS | TaskAssignmentStatus.BLOCKED;
  reason?: string;
}

export const updateTaskAssignmentStatus = async (
  input: UpdateTaskAssignmentStatusInput,
  actorId: string,
) => {
  if (!mongoose.isValidObjectId(actorId)) {
    throw new Error('Invalid user ID.');
  }

  if (!mongoose.isValidObjectId(input.assignmentId)) {
    throw new Error('Invalid task assignment ID.');
  }

  if (
    input.status !== TaskAssignmentStatus.IN_PROGRESS &&
    input.status !== TaskAssignmentStatus.BLOCKED
  ) {
    throw new Error('Invalid assignment status transition.');
  }

  const session = await mongoose.startSession();

  try {
    let updatedAssignment: InstanceType<typeof TaskAssignment> | null = null;

    await session.withTransaction(async () => {
      const actor = await User.findById(actorId)
        .select('role accountStatus employmentStatus')
        .session(session);

      if (!actor) {
        throw new Error('User not found.');
      }

      if (
        actor.role !== UserRole.DEVELOPER ||
        actor.accountStatus !== AccountStatus.ACTIVE ||
        actor.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Only active developers can update their own task assignments.',
        );
      }

      const assignment = await TaskAssignment.findById(
        input.assignmentId,
      ).session(session);

      if (!assignment) {
        throw new Error('Task assignment not found.');
      }

      if (assignment.unassignedAt) {
        throw new Error('This task assignment is no longer active.');
      }

      if (assignment.userId.toString() !== actor._id.toString()) {
        throw new Error(
          'Developers can only update their own task assignments.',
        );
      }

      const previousStatus = assignment.status;

      const allowedTransitions: Record<
        TaskAssignmentStatus,
        TaskAssignmentStatus[]
      > = {
        [TaskAssignmentStatus.ASSIGNED]: [TaskAssignmentStatus.IN_PROGRESS],
        [TaskAssignmentStatus.IN_PROGRESS]: [TaskAssignmentStatus.BLOCKED],
        [TaskAssignmentStatus.BLOCKED]: [TaskAssignmentStatus.IN_PROGRESS],
        [TaskAssignmentStatus.SUBMITTED]: [],
        [TaskAssignmentStatus.COMPLETED]: [],
        [TaskAssignmentStatus.REJECTED]: [TaskAssignmentStatus.IN_PROGRESS],
      };

      if (!allowedTransitions[previousStatus].includes(input.status)) {
        throw new Error(
          `Cannot change assignment status from ${previousStatus} to ${input.status}.`,
        );
      }

      const task = await Task.findById(assignment.taskId)
        .select('title status projectId')
        .session(session);

      if (!task) {
        throw new Error('Task not found.');
      }

      assignment.status = input.status;

      await assignment.save({ session });

      // Preserve every assignment status transition.
      await TaskAssignmentStatusHistory.create(
        [
          {
            assignmentId: assignment._id,
            previousStatus,
            newStatus: input.status,
            changedBy: actor._id,
            reason: input.reason?.trim() || null,
            changedAt: new Date(),
          },
        ],
        { session },
      );

      // Recalculate the overall task status.
      const activeAssignments = await TaskAssignment.find({
        taskId: task._id,
        unassignedAt: null,
      })
        .select('status')
        .session(session);

      let nextTaskStatus: TaskStatus | null = null;

      if (input.status === TaskAssignmentStatus.BLOCKED) {
        const allAssignmentsBlocked =
          activeAssignments.length > 0 &&
          activeAssignments.every(
            (item) => item.status === TaskAssignmentStatus.BLOCKED,
          );

        nextTaskStatus = allAssignmentsBlocked
          ? TaskStatus.BLOCKED
          : TaskStatus.IN_PROGRESS;
      } else {
        nextTaskStatus = TaskStatus.IN_PROGRESS;
      }

      if (task.status !== nextTaskStatus) {
        const previousTaskStatus = task.status;

        const project = await Project.findById(task.projectId)
          .select('ownerId')
          .session(session);

        if (!project) {
          throw new Error('Project not found.');
        }

        const projectOwner = await User.findById(project.ownerId)
          .select('email')
          .session(session);

        if (!projectOwner) {
          throw new Error('Project owner not found.');
        }

        const message = `Task "${task.title}" status changed from ${previousTaskStatus} to ${nextTaskStatus}.`;

        await createNotification(
          {
            recipientId: project.ownerId,
            category: NotificationCategory.TASKS,
            eventType: NotificationEventType.TASK_STATUS_CHANGED,
            title: 'Task status updated',
            message,
            entityType: 'TASK',
            entityId: task._id,
            actionUrl: `/tasks/${task._id}`,
            metadata: {
              previousStatus: previousTaskStatus,
              newStatus: nextTaskStatus,
              assignmentId: assignment._id.toString(),
            },
            idempotencyKey: `task-status-changed:${task._id}:${nextTaskStatus}:${Date.now()}`,
            email: projectOwner.email
              ? {
                  recipientEmail: projectOwner.email,
                  subject: 'Task status updated',
                  template: 'task-status-changed',
                  payload: { text: message },
                }
              : undefined,
          },
          session,
        );

        task.status = nextTaskStatus;

        await task.save({ session });

        await TaskStatusHistory.create(
          [
            {
              taskId: task._id,
              previousStatus: previousTaskStatus,
              newStatus: nextTaskStatus,
              changedBy: actor._id,
              reason: input.reason?.trim() || null,
              changedAt: new Date(),
            },
          ],
          { session },
        );

        await createActivityLog(
          {
            actorId: actor._id,
            action: ActivityAction.TASK_STATUS_CHANGED,
            resourceType: 'TASK',
            resourceId: task._id,
            description: `Changed task status from ${previousTaskStatus} to ${nextTaskStatus}: ${task.title}`,
            metadata: {
              previousStatus: previousTaskStatus,
              newStatus: nextTaskStatus,
              assignmentId: assignment._id.toString(),
            },
          },
          session,
        );
      }

      await createActivityLog(
        {
          actorId: actor._id,
          action: ActivityAction.TASK_ASSIGNMENT_STATUS_CHANGED,
          resourceType: 'TASK_ASSIGNMENT',
          resourceId: assignment._id,
          description: `Changed assignment status from ${previousStatus} to ${input.status}`,
          metadata: {
            taskId: task._id.toString(),
            previousStatus,
            newStatus: input.status,
          },
        },
        session,
      );

      updatedAssignment = assignment;
    });

    if (!updatedAssignment) {
      throw new Error('Task assignment status update failed.');
    }

    return updatedAssignment;
  } finally {
    await session.endSession();
  }
};
export const submitTaskAssignment = async (
  input: SubmitTaskAssignmentInput,
  actorId: string,
) => {
  if (!mongoose.isValidObjectId(actorId)) {
    throw new Error('Invalid submitting user ID.');
  }

  if (!mongoose.isValidObjectId(input.assignmentId)) {
    throw new Error('Invalid task assignment ID.');
  }

  const completionNote = input.completionNote?.trim();

  if (!completionNote || completionNote.length > 5000) {
    throw new Error(
      'Completion note is required and must not exceed 5000 characters.',
    );
  }

  if (!Array.isArray(input.evidenceLinks) || input.evidenceLinks.length === 0) {
    throw new Error('At least one evidence link is required.');
  }

  const evidenceLinks = input.evidenceLinks.map((link) =>
    typeof link === 'string' ? link.trim() : '',
  );

  const validEvidenceLinks = evidenceLinks.every((link) => {
    try {
      const url = new URL(link);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  });

  if (!validEvidenceLinks) {
    throw new Error('All evidence links must be valid HTTP or HTTPS URLs.');
  }

  const session = await mongoose.startSession();

  try {
    let createdSubmission: InstanceType<
      typeof TaskAssignmentSubmission
    > | null = null;

    await session.withTransaction(async () => {
      const actor = await User.findById(actorId)
        .select('role accountStatus employmentStatus')
        .session(session);

      if (!actor) {
        throw new Error('Submitting user not found.');
      }

      if (
        actor.role !== UserRole.DEVELOPER ||
        actor.accountStatus !== AccountStatus.ACTIVE ||
        actor.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error('Only active developers can submit task assignments.');
      }

      const assignment = await TaskAssignment.findById(
        input.assignmentId,
      ).session(session);

      if (!assignment) {
        throw new Error('Task assignment not found.');
      }

      if (assignment.unassignedAt) {
        throw new Error('This task assignment is no longer active.');
      }

      if (assignment.userId.toString() !== actor._id.toString()) {
        throw new Error(
          'Developers can only submit their own task assignments.',
        );
      }

      if (assignment.status !== TaskAssignmentStatus.IN_PROGRESS) {
        throw new Error(
          'Only assignments with IN_PROGRESS status can be submitted.',
        );
      }

      const task = await Task.findById(assignment.taskId).session(session);

      if (!task) {
        throw new Error('Task not found.');
      }

      if (task.status !== TaskStatus.IN_PROGRESS) {
        throw new Error(
          'Only tasks with IN_PROGRESS status can receive submissions.',
        );
      }

      const submittedAt = new Date();
      const previousAssignmentStatus = assignment.status;

      const submission = new TaskAssignmentSubmission({
        assignmentId: assignment._id,
        submittedBy: actor._id,
        completionNote,
        evidenceLinks,
        submittedAt,
        reviewStatus: SubmissionReviewStatus.PENDING,
        reviewedBy: null,
        reviewedAt: null,
        rejectionReason: null,
      });

      await submission.save({ session });

      assignment.status = TaskAssignmentStatus.SUBMITTED;
      assignment.submittedAt = submittedAt;

      await assignment.save({ session });

      await TaskAssignmentStatusHistory.create(
        [
          {
            assignmentId: assignment._id,
            previousStatus: previousAssignmentStatus,
            newStatus: TaskAssignmentStatus.SUBMITTED,
            changedBy: actor._id,
            reason: 'Developer submitted work for review.',
            changedAt: submittedAt,
          },
        ],
        { session },
      );

      const activeAssignments = await TaskAssignment.find({
        taskId: task._id,
        unassignedAt: null,
      })
        .select('status')
        .session(session);

      const allAssignmentsCompleted =
        activeAssignments.length > 0 &&
        activeAssignments.every(
          (item) => item.status === TaskAssignmentStatus.COMPLETED,
        );

      const allWorkSubmitted =
        activeAssignments.length > 0 &&
        activeAssignments.every(
          (item) =>
            item.status === TaskAssignmentStatus.SUBMITTED ||
            item.status === TaskAssignmentStatus.COMPLETED,
        );

      const allAssignmentsBlocked =
        activeAssignments.length > 0 &&
        activeAssignments.every(
          (item) => item.status === TaskAssignmentStatus.BLOCKED,
        );

      let nextTaskStatus: TaskStatus;

      if (allAssignmentsCompleted) {
        nextTaskStatus = TaskStatus.DONE;
      } else if (allWorkSubmitted) {
        nextTaskStatus = TaskStatus.AWAITING_APPROVAL;
      } else if (allAssignmentsBlocked) {
        nextTaskStatus = TaskStatus.BLOCKED;
      } else {
        nextTaskStatus = TaskStatus.IN_PROGRESS;
      }

      if (task.status !== nextTaskStatus) {
        const previousTaskStatus = task.status;

        task.status = nextTaskStatus;

        await task.save({ session });

        await TaskStatusHistory.create(
          [
            {
              taskId: task._id,
              previousStatus: previousTaskStatus,
              newStatus: nextTaskStatus,
              changedBy: actor._id,
              reason: 'Task status updated following developer submission.',
              changedAt: submittedAt,
            },
          ],
          { session },
        );

        await createActivityLog(
          {
            actorId: actor._id,
            action: ActivityAction.TASK_STATUS_CHANGED,
            resourceType: 'TASK',
            resourceId: task._id,
            description: `Changed task status from ${previousTaskStatus} to ${nextTaskStatus}: ${task.title}`,
            metadata: {
              previousStatus: previousTaskStatus,
              newStatus: nextTaskStatus,
              assignmentId: assignment._id.toString(),
              submissionId: submission._id.toString(),
            },
          },
          session,
        );
      }

      await createActivityLog(
        {
          actorId: actor._id,
          action: ActivityAction.TASK_ASSIGNMENT_SUBMITTED,
          resourceType: 'TASK_ASSIGNMENT',
          resourceId: assignment._id,
          targetUserId: actor._id,
          description: `Submitted work for task: ${task.title}`,
          metadata: {
            taskId: task._id.toString(),
            submissionId: submission._id.toString(),
            submittedAt: submittedAt.toISOString(),
            evidenceLinkCount: evidenceLinks.length,
            assignmentStatus: assignment.status,
            taskStatus: nextTaskStatus,
          },
        },
        session,
      );

      const project = await Project.findById(task.projectId)
        .select('ownerId')
        .session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      const projectOwner = await User.findById(project.ownerId)
        .select('email')
        .session(session);

      if (!projectOwner) {
        throw new Error('Project owner not found.');
      }

      const message = `Work has been submitted for review on task "${task.title}".`;

      await createNotification(
        {
          recipientId: project.ownerId,
          category: NotificationCategory.TASKS,
          eventType: NotificationEventType.TASK_SUBMITTED,
          title: 'Task submitted for review',
          message,
          entityType: 'TASK',
          entityId: task._id,
          actionUrl: `/tasks/${task._id}`,
          metadata: {
            taskId: task._id.toString(),
            assignmentId: assignment._id.toString(),
            submissionId: submission._id.toString(),
          },
          idempotencyKey: `task-submitted:${submission._id}`,
          email: projectOwner.email
            ? {
                recipientEmail: projectOwner.email,
                subject: 'Task submitted for review',
                template: 'task-submitted',
                payload: { text: message },
              }
            : undefined,
        },
        session,
      );

      createdSubmission = submission;
    });

    if (!createdSubmission) {
      throw new Error('Task assignment submission failed.');
    }

    return createdSubmission;
  } finally {
    await session.endSession();
  }
};
