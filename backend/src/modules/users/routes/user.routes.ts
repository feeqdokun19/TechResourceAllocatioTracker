
import { Router } from 'express';

import { createUserController } from '../controllers/user.controller.js';

const router = Router();

/**
 * User routes
 */

// Temporary development route.
// We will protect this endpoint with authentication
// and role-based authorisation before exposing it.
router.post('/', createUserController);

export default router;
