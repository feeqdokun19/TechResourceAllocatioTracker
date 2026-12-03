import { Router } from 'express';

import { authenticate } from '../../../middleware/auth.middleware.js';

import {
  discoverResourcesController,
} from '../controllers/resource-discovery.controller.js';

const router = Router();

router.use(authenticate);

router.post(
  '/discover',
  discoverResourcesController,
);

export default router;
