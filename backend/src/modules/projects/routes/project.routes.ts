
import { Router } from 'express';

import {
  authenticate,
} from '../../../middleware/auth.middleware.js';

import {
  authorize,
} from '../../../middleware/authorize.js';

import {
  UserRole,
} from '../../users/models/user.model.js';

import {
  addProjectMemberController,
  createProjectController,
  getProjectController,
  getProjectsController,
  grantProjectPermissionController,
  removeProjectMemberController,
  revokeProjectPermissionController,
  updateProjectController,
} from '../controllers/project.controller.js';

import {
  grantTaskApprovalDelegationController,
  revokeTaskApprovalDelegationController,
} from '../controllers/task-approval-delegation.controller.js';

import {
  approveTaskSubmissionController,
  rejectTaskSubmissionController,
} from '../controllers/task-submission-review.controller.js';

const router = Router();

// Project creation: SUPER_ADMIN and ADMIN only.
router.post(
  '/',
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  createProjectController,
);

// Retrieve projects based on the authenticated user's access scope.
router.get(
  '/',
  authenticate,
  getProjectsController,
);

// Retrieve one project after checking the authenticated user's access.
router.get(
  '/:projectId',
  authenticate,
  getProjectController,
);

// Grant project-level permission: SUPER_ADMIN and ADMIN only.
router.post(
  '/:projectId/permissions',
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  grantProjectPermissionController,
);

// Revoke project-level permission: SUPER_ADMIN and ADMIN only.
router.delete(
  '/:projectId/permissions/:userId/:permission',
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  revokeProjectPermissionController,
);

// Grant project-specific task approval delegation: SUPER_ADMIN and ADMIN only.
router.post(
  '/:projectId/task-approval-delegations',
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  grantTaskApprovalDelegationController,
);

// Revoke project-specific task approval delegation: SUPER_ADMIN and ADMIN only.
router.delete(
  '/:projectId/task-approval-delegations/:userId',
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  revokeTaskApprovalDelegationController,
);

// Review task submissions using the project's approval policy.
router.post(
  '/:projectId/task-submissions/:submissionId/approve',
  authenticate,
  approveTaskSubmissionController,
);

router.post(
  '/:projectId/task-submissions/:submissionId/reject',
  authenticate,
  rejectTaskSubmissionController,
);

router.patch(
  '/:projectId',
  authenticate,
  updateProjectController,
);

// Add a DEVELOPER to a project.
router.post(
  '/:projectId/members',
  authenticate,
  addProjectMemberController,
);

// Remove a DEVELOPER from a project.
router.delete(
  '/:projectId/members/:userId',
  authenticate,
  removeProjectMemberController,
);


export default router;
