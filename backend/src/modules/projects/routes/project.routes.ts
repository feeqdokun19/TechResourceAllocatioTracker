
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
  getProjectsController,
  grantProjectPermissionController,
  removeProjectMemberController,
  revokeProjectPermissionController,
  updateProjectController,
} from '../controllers/project.controller.js';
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
