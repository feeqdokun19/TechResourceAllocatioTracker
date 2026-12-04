import mongoose from 'mongoose';

import Notification, {
  NotificationCategory,
} from '../models/notification.model.js';

export interface ListNotificationsInput {
  page?: number;
  limit?: number;
  unreadOnly?: boolean;
  category?: NotificationCategory;
}

export const listNotifications = async (
  recipientId: mongoose.Types.ObjectId,
  input: ListNotificationsInput = {},
) => {
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const limit = Math.min(100, Math.max(1, Math.floor(input.limit ?? 20)));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = {
    recipientId,
    archivedAt: null,
  };

  if (input.unreadOnly) {
    filter.readAt = null;
  }

  if (input.category) {
    filter.category = input.category;
  }

  const [notifications, total] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
  ]);

  return {
    notifications,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
};

export const getUnreadNotificationCount = async (
  recipientId: mongoose.Types.ObjectId,
): Promise<number> => {
  return Notification.countDocuments({
    recipientId,
    readAt: null,
    archivedAt: null,
  });
};

export const markNotificationAsRead = async (
  recipientId: mongoose.Types.ObjectId,
  notificationId: mongoose.Types.ObjectId,
) => {
  return Notification.findOneAndUpdate(
    {
      _id: notificationId,
      recipientId,
      archivedAt: null,
      readAt: null,
    },
    {
      $set: {
        readAt: new Date(),
      },
    },
    {
      returnDocument: 'after',
    },
  );
};

export const markAllNotificationsAsRead = async (
  recipientId: mongoose.Types.ObjectId,
) => {
  const result = await Notification.updateMany(
    {
      recipientId,
      archivedAt: null,
      readAt: null,
    },
    {
      $set: {
        readAt: new Date(),
      },
    },
  );

  return {
    modifiedCount: result.modifiedCount,
  };
};

export const archiveNotification = async (
  recipientId: mongoose.Types.ObjectId,
  notificationId: mongoose.Types.ObjectId,
) => {
  return Notification.findOneAndUpdate(
    {
      _id: notificationId,
      recipientId,
      archivedAt: null,
    },
    {
      $set: {
        archivedAt: new Date(),
      },
    },
    {
      returnDocument: 'after',
    },
  );
};

export const archiveAllNotifications = async (
  recipientId: mongoose.Types.ObjectId,
) => {
  const result = await Notification.updateMany(
    {
      recipientId,
      archivedAt: null,
    },
    {
      $set: {
        archivedAt: new Date(),
      },
    },
  );

  return {
    modifiedCount: result.modifiedCount,
  };
};
