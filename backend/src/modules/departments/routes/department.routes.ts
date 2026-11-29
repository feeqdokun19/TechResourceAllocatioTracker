
import { Router } from 'express';

import { authenticate } from '../../../middleware/auth.middleware.js';
import { authorize } from '../../../middleware/authorize.js';

import { UserRole } from '../../users/models/user.model.js';

import {
  createDepartmentController,
  getDepartmentsController,
  updateDepartmentController,
  appointDepartmentHeadController,
  removeDepartmentHeadController,
} from '../controllers/department.controller.js';

const router = Router();

// Retrieve active departments. Authentication is required.
router.get(
  '/',
  authenticate,
  getDepartmentsController,
);

// Create a department. Only Super Admin and Admin are authorised.
router.post(
  '/',
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  createDepartmentController,
);

// Update a department. Only Super Admin and Admin are authorised.
router.patch(
  '/:departmentId',
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  updateDepartmentController,
);

// Appoint a Head of Department. Only Super Admin is authorised.
router.put(
  '/:departmentId/head',
  authenticate,
  authorize(UserRole.SUPER_ADMIN),
  appointDepartmentHeadController,
);

// Remove a Head of Department. Only Super Admin is authorised.
router.delete(
  '/:departmentId/head',
  authenticate,
  authorize(UserRole.SUPER_ADMIN),
  removeDepartmentHeadController,
);

export default router;
