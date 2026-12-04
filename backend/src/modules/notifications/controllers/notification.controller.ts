import mongoose from 'mongoose';
import type { Response } from 'express';

import type { AuthenticatedRequest } from '../../../middleware/auth.middleware.js';

import { NotificationCategory } from '../models/notification.model.js';

import { updateNotificationPreferencesSchema } from '../validators/notification.validator.js';

import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../services/notification-preference.service.js';

import {
  archiveAllNotifications,
  archiveNotification,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '../services/notification-query.service.js';

const getRecipientId = (
  req: AuthenticatedRequest,
): mongoose.Types.ObjectId | null => {
  if (!req.user || !mongoose.isValidObjectId(req.user.id)) {
    return null;
  }

  return new mongoose.Types.ObjectId(req.user.id);
};

const handleNotificationError = (
  error: unknown,
  res: Response,
  operation: string,
): void => {
  console.error(`${operation} notification controller error:`, error);

  res.status(500).json({
    success: false,
    message: `Unable to ${operation.toLowerCase()}.`,
  });
};

export const listNotificationsController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const recipientId = getRecipientId(req);

    if (!recipientId) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const pageValue =
      typeof req.query.page === 'string' ? Number(req.query.page) : 1;

    const limitValue =
      typeof req.query.limit === 'string' ? Number(req.query.limit) : 20;

    if (
      !Number.isInteger(pageValue) ||
      pageValue < 1 ||
      !Number.isInteger(limitValue) ||
      limitValue < 1 ||
      limitValue > 100
    ) {
      res.status(400).json({
        success: false,
        message: 'Invalid pagination parameters.',
      });
      return;
    }

    const unreadOnlyValue = req.query.unreadOnly;

    if (
      unreadOnlyValue !== undefined &&
      unreadOnlyValue !== 'true' &&
      unreadOnlyValue !== 'false'
    ) {
      res.status(400).json({
        success: false,
        message: 'Invalid unreadOnly filter.',
      });
      return;
    }

    const category =
      typeof req.query.category === 'string' ? req.query.category : undefined;

    if (
      category &&
      !Object.values(NotificationCategory).includes(
        category as NotificationCategory,
      )
    ) {
      res.status(400).json({
        success: false,
        message: 'Invalid notification category.',
      });
      return;
    }

    const result = await listNotifications(recipientId, {
      page: pageValue,
      limit: limitValue,
      unreadOnly: unreadOnlyValue === 'true',
      category: category as NotificationCategory | undefined,
    });

    res.status(200).json({
      success: true,
      message: 'Notifications retrieved successfully.',
      data: result.notifications,
      pagination: result.pagination,
    });
  } catch (error: unknown) {
    handleNotificationError(error, res, 'Retrieve notifications');
  }
};

export const unreadNotificationCountController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const recipientId = getRecipientId(req);

    if (!recipientId) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const count = await getUnreadNotificationCount(recipientId);

    res.status(200).json({
      success: true,
      message: 'Unread notification count retrieved successfully.',
      data: { count },
    });
  } catch (error: unknown) {
    handleNotificationError(error, res, 'Retrieve unread notification count');
  }
};

export const markNotificationAsReadController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const recipientId = getRecipientId(req);

    if (!recipientId) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const notificationId = req.params.notificationId;

    if (
      typeof notificationId !== 'string' ||
      !mongoose.isValidObjectId(notificationId)
    ) {
      res.status(400).json({
        success: false,
        message: 'Invalid notification ID.',
      });
      return;
    }

    const notification = await markNotificationAsRead(
      recipientId,
      new mongoose.Types.ObjectId(notificationId),
    );

    if (!notification) {
      res.status(404).json({
        success: false,
        message: 'Unread notification not found.',
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Notification marked as read.',
      data: notification,
    });
  } catch (error: unknown) {
    handleNotificationError(error, res, 'Mark notification as read');
  }
};

export const markAllNotificationsAsReadController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const recipientId = getRecipientId(req);

    if (!recipientId) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const result = await markAllNotificationsAsRead(recipientId);

    res.status(200).json({
      success: true,
      message: 'All notifications marked as read.',
      data: result,
    });
  } catch (error: unknown) {
    handleNotificationError(error, res, 'Mark all notifications as read');
  }
};

export const archiveNotificationController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const recipientId = getRecipientId(req);

    if (!recipientId) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const notificationId = req.params.notificationId;

    if (
      typeof notificationId !== 'string' ||
      !mongoose.isValidObjectId(notificationId)
    ) {
      res.status(400).json({
        success: false,
        message: 'Invalid notification ID.',
      });
      return;
    }

    const notification = await archiveNotification(
      recipientId,
      new mongoose.Types.ObjectId(notificationId),
    );

    if (!notification) {
      res.status(404).json({
        success: false,
        message: 'Notification not found.',
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Notification archived successfully.',
      data: notification,
    });
  } catch (error: unknown) {
    handleNotificationError(error, res, 'Archive notification');
  }
};

export const archiveAllNotificationsController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const recipientId = getRecipientId(req);

    if (!recipientId) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const result = await archiveAllNotifications(recipientId);

    res.status(200).json({
      success: true,
      message: 'All notifications archived successfully.',
      data: result,
    });
  } catch (error: unknown) {
    handleNotificationError(error, res, 'Archive all notifications');
  }
};

export const getNotificationPreferencesController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const recipientId = getRecipientId(req);

    if (!recipientId) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const preferences = await getNotificationPreferences(recipientId);

    res.status(200).json({
      success: true,
      message: 'Notification preferences retrieved successfully.',
      data: preferences,
    });
  } catch (error: unknown) {
    handleNotificationError(error, res, 'Retrieve notification preferences');
  }
};

export const updateNotificationPreferencesController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const recipientId = getRecipientId(req);

    if (!recipientId) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
      });
      return;
    }

    const validation = updateNotificationPreferencesSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const preferences = await updateNotificationPreferences(
      recipientId,
      validation.data,
    );

    res.status(200).json({
      success: true,
      message: 'Notification preferences updated successfully.',
      data: preferences,
    });
  } catch (error: unknown) {
    handleNotificationError(error, res, 'Update notification preferences');
  }
};
