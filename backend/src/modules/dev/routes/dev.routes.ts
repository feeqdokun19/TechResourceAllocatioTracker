import { Router } from 'express';

import {
  createDevelopmentTestUser,
  createDevelopmentSuperAdmin,
} from '../controllers/dev-bootstrap.controller.js';

const router = Router();

// Development-only test account creation.
router.post('/bootstrap-user', createDevelopmentTestUser);

// One-time initial Super Admin creation.
router.post('/bootstrap-super-admin', createDevelopmentSuperAdmin);

export default router;
