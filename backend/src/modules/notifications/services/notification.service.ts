import mongoose from 'mongoose';

import EmailOutbox from '../models/email-outbox.model.js';

import Notification, {
  INotification,
  NotificationCategory,
  NotificationEventType,
} from '../models/notification.model.js';

import NotificationPreference from '../models/notification-preference.model.js';

interface EmailNotificationInput {
  recipientEmail: string;
  subject: string;
  template: string;
  payload?: Record<string, unknown>;
}

export interface CreateNotificationInput {
  recipientId: mongoose.Types.ObjectId;
  category: NotificationCategory;
  eventType: NotificationEventType;
  title: string;
  message: string;
  idempotencyKey: string;
  entityType?: string;
  entityId?: mongoose.Types.ObjectId;
  actionUrl?: string;
  metadata?: Record<string, unknown>;
  email?: EmailNotificationInput;
}

interface CreateNotificationResult {
  notification: INotification | null;
  emailQueued: boolean;
}

const isSafeRelativeActionUrl = (actionUrl: string): boolean => {
  return (
    actionUrl.startsWith('/') &&
    !actionUrl.startsWith('//') &&
    !actionUrl.includes('\\') &&
    !/[\r\n]/.test(actionUrl)
  );
};

const getPreference = (
  preferences: Record<string, boolean> | undefined,
  category: NotificationCategory,
): boolean => {
  if (!preferences || preferences[category] === undefined) {
    return true;
  }

  return preferences[category] === true;
};

export const createNotification = async (
  input: CreateNotificationInput,
  session?: mongoose.ClientSession,
): Promise<CreateNotificationResult> => {
  const idempotencyKey = input.idempotencyKey.trim();

  if (!idempotencyKey) {
    throw new Error('Notification idempotency key is required');
  }

  if (idempotencyKey.length > 194) {
    throw new Error(
      'Notification idempotency key must not exceed 194 characters',
    );
  }

  if (input.actionUrl && !isSafeRelativeActionUrl(input.actionUrl)) {
    throw new Error('Notification action URL must be a safe relative path');
  }

  const preferenceQuery = NotificationPreference.findOne({
    userId: input.recipientId,
  });

  if (session) {
    preferenceQuery.session(session);
  }

  const preferences = await preferenceQuery.lean();

  const inAppEnabled = getPreference(
    preferences?.inApp as Record<string, boolean> | undefined,
    input.category,
  );

  const emailEnabled = getPreference(
    preferences?.email as Record<string, boolean> | undefined,
    input.category,
  );

  let notification: INotification | null = null;
  let emailQueued = false;

  if (inAppEnabled) {
    const notificationData = {
      recipientId: input.recipientId,
      category: input.category,
      eventType: input.eventType,
      title: input.title,
      message: input.message,
      entityType: input.entityType,
      entityId: input.entityId,
      actionUrl: input.actionUrl,
      metadata: input.metadata ?? {},
      idempotencyKey,
    };

    const result = await Notification.findOneAndUpdate(
      {
        recipientId: input.recipientId,
        idempotencyKey,
      },
      {
        $setOnInsert: notificationData,
      },
      {
        upsert: true,
        returnDocument: 'after',
        setDefaultsOnInsert: true,
        runValidators: true,
        ...(session ? { session } : {}),
      },
    );

    notification = result;
  }

  if (emailEnabled && input.email) {
    const emailData = {
      userId: input.recipientId,
      recipientEmail: input.email.recipientEmail,
      eventType: input.eventType,
      subject: input.email.subject,
      template: input.email.template,
      payload: input.email.payload ?? {},
      idempotencyKey: `${idempotencyKey}:email`,
    };

    await EmailOutbox.findOneAndUpdate(
      {
        userId: input.recipientId,
        idempotencyKey: emailData.idempotencyKey,
      },
      {
        $setOnInsert: emailData,
      },
      {
        upsert: true,
        returnDocument: 'after',
        setDefaultsOnInsert: true,
        runValidators: true,
        ...(session ? { session } : {}),
      },
    );

    emailQueued = true;
  }

  return {
    notification,
    emailQueued,
  };
};
