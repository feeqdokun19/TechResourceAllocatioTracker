import { Router } from 'express';

import { authenticate } from '../../../middleware/auth.middleware.js';
import { authorize } from '../../../middleware/authorize.js';

import { UserRole } from '../../users/models/user.model.js';

import {
  getAuditLogController,
  listAuditLogsController,
} from '../controllers/audit.controller.js';

const router = Router();

router.use(authenticate);
router.use(authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN));

router.get('/', listAuditLogsController);
router.get('/:auditId', getAuditLogController);

export default router;
