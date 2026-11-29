
import { Router } from 'express';

import { authenticate } from '../../../middleware/auth.middleware.js';
import { authorize } from '../../../middleware/authorize.js';

import { UserRole } from '../models/user.model.js';

import {
  createAdministrativeUserController,
} from '../controllers/administrative-user.controller.js';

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

export default router;
