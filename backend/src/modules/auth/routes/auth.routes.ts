
import { Router } from 'express';

import {
  loginController,
  refreshController,
  logoutController,
  changePasswordController,
} from '../controllers/auth.controller.js';

import type { AuthenticatedRequest } from '../../../middleware/auth.middleware.js';

import {
  loginRateLimiter,
  refreshRateLimiter,
} from '../../../middleware/auth-rate-limit.js';

import { validateRequestOrigin } from '../../../middleware/validate-origin.js';


import { authenticate } from '../../../middleware/auth.middleware.js';

const router = Router();

router.post(
  '/login',
  loginRateLimiter,
  validateRequestOrigin,
  loginController,
);

router.post(
  '/refresh',
  refreshRateLimiter,
  validateRequestOrigin,
  refreshController,
);

router.post(
  '/logout',
  refreshRateLimiter,
  validateRequestOrigin,
  logoutController,
);

// Get the currently authenticated user's profile
// Get the currently authenticated user's profile
router.post(
  '/change-password',
  authenticate,
  validateRequestOrigin,
  changePasswordController,
);

router.get('/me', authenticate, (req, res) => {
  const authenticatedRequest = req as AuthenticatedRequest;

  res.status(200).json({
    success: true,
    message: 'Authenticated user retrieved successfully.',
    data: {
      user: authenticatedRequest.user,
    },
  });
});


export default router;