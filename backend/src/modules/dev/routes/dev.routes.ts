import { Router } from 'express';

import {
  createDevelopmentTestUser,
  createDevelopmentSuperAdmin,
  resetDevelopmentUserPassword,
  resetDevelopmentSuperAdminPassword,
} from '../controllers/dev-bootstrap.controller.js';

const router = Router();

// Development-only test account creation.
router.post('/bootstrap-user', createDevelopmentTestUser);

// One-time initial Super Admin creation.
router.post('/bootstrap-super-admin', createDevelopmentSuperAdmin);

router.patch('/reset-user-password', resetDevelopmentUserPassword);

router.patch(
  '/reset-super-admin-password',
  resetDevelopmentSuperAdminPassword,
);

export default router;
