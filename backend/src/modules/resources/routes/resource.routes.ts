import { Router } from 'express';

import { authenticate } from '../../../middleware/auth.middleware.js';

import {
  discoverResourcesController,
} from '../controllers/resource-discovery.controller.js';

import {
  createResourceAllocationController,
  updateResourceAllocationController,
  releaseResourceAllocationController,
  completeResourceAllocationController,
} from '../controllers/resource-allocation.controller.js';

const router = Router();

router.use(authenticate);

// Resource discovery
router.post(
  '/discover',
  discoverResourcesController,
);

// Resource allocation lifecycle
router.post(
  '/allocations',
  createResourceAllocationController,
);

router.patch(
  '/allocations/:allocationId',
  updateResourceAllocationController,
);

router.post(
  '/allocations/:allocationId/release',
  releaseResourceAllocationController,
);

router.post(
  '/allocations/:allocationId/complete',
  completeResourceAllocationController,
);

export default router;
