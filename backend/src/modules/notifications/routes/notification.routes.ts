import { Router } from 'express';

import { authenticate } from '../../../middleware/auth.middleware.js';

import {
  archiveAllNotificationsController,
  archiveNotificationController,
  getNotificationPreferencesController,
  listNotificationsController,
  markAllNotificationsAsReadController,
  markNotificationAsReadController,
  unreadNotificationCountController,
  updateNotificationPreferencesController,
} from '../controllers/notification.controller.js';

const router = Router();

router.use(authenticate);

router.get('/', listNotificationsController);

router.get('/unread-count', unreadNotificationCountController);

router.patch('/read-all', markAllNotificationsAsReadController);

router.patch('/archive-all', archiveAllNotificationsController);

router.get('/preferences', getNotificationPreferencesController);

router.patch('/preferences', updateNotificationPreferencesController);

router.patch('/:notificationId/read', markNotificationAsReadController);

router.patch('/:notificationId/archive', archiveNotificationController);

export default router;
