
import { Router } from 'express';

import { authenticate } from '../../../middleware/auth.middleware.js';
import { authorize } from '../../../middleware/authorize.js';

import { UserRole } from '../models/user.model.js';

import {
  createAdministrativeUserController,
} from '../controllers/administrative-user.controller.js';

import {
  getResourceProfileController,
  updateResourceProfileController,
} from '../controllers/resource-profile.controller.js';

import {
  activateAdministrativeAccountController,
} from '../controllers/account-activation.controller.js';


const router = Router();

/**
 * Administrative user routes
 *
 * Only SUPER_ADMIN and ADMIN can create accounts.
 * The service enforces the specific roles each creator
 * is permitted to create.
 */

router.post(
  '/',
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  createAdministrativeUserController,
);

router.patch(
  '/:userId/activate',
  authenticate,
  authorize(UserRole.SUPER_ADMIN),
  activateAdministrativeAccountController,
);

/**
 * Professional resource profile routes.
 *
 * Authentication is required.
 * The resource profile policy enforces role-based
 * and department-based access within the service layer.
 */

// Retrieve a professional profile.
router.get(
  '/:userId/profile',
  authenticate,
  getResourceProfileController,
);

// Create or update a professional profile.
router.patch(
  '/:userId/profile',
  authenticate,
  updateResourceProfileController,
);
export default router;
