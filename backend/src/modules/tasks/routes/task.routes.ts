
import { Router } from 'express';

import {
  authenticate,
} from '../../../middleware/auth.middleware.js';

import {
  createTaskController,
  assignDeveloperToTaskController,
  unassignDeveloperFromTaskController,
  updateTaskAssignmentStatusController,
  submitTaskAssignmentController,
  getTasksController,
  getTaskDetailsController,
} from '../controllers/task.controller.js';

const router = Router();

// List tasks visible to the authenticated user.
router.get(
  '/',
  authenticate,
  getTasksController,
);

// Retrieve a task and its related activity.
router.get(
  '/:taskId',
  authenticate,
  getTaskDetailsController,
);

// Create a task.
router.post(
  '/',
  authenticate,
  createTaskController,
);

// Assign a developer to a task.
router.post(
  '/:taskId/assignments',
  authenticate,
  assignDeveloperToTaskController,
);

// Unassign a developer while preserving the assignment record.
router.delete(
  '/assignments/:assignmentId',
  authenticate,
  unassignDeveloperFromTaskController,
);

// Update the authenticated developer's assignment status.
router.patch(
  '/assignments/:assignmentId/status',
  authenticate,
  updateTaskAssignmentStatusController,
);

// Submit completed work for review.
router.post(
  '/assignments/:assignmentId/submissions',
  authenticate,
  submitTaskAssignmentController,
);

export default router;
