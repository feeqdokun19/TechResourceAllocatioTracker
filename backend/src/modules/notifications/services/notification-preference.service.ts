import mongoose from 'mongoose';

import NotificationPreference from '../models/notification-preference.model.js';
import { NotificationCategory } from '../models/notification.model.js';

export type NotificationChannel = 'inApp' | 'email';

export type CategoryPreferences = Record<NotificationCategory, boolean>;

export interface UpdateNotificationPreferencesInput {
  inApp?: Partial<CategoryPreferences>;
  email?: Partial<CategoryPreferences>;
}

const defaultPreferences = (): CategoryPreferences => ({
  [NotificationCategory.PROJECTS]: true,
  [NotificationCategory.TASKS]: true,
  [NotificationCategory.RESOURCE_ALLOCATIONS]: true,
  [NotificationCategory.SKILLS]: true,
  [NotificationCategory.SYSTEM]: true,
});

const mergePreferences = (
  current: Record<string, boolean> | undefined,
): CategoryPreferences => ({
  ...defaultPreferences(),
  ...(current ?? {}),
});

const normalizePreferences = (preferences: {
  userId: mongoose.Types.ObjectId;
  inApp: unknown;
  email: unknown;
}) => ({
  userId: preferences.userId,
  inApp: mergePreferences(
    preferences.inApp as Record<string, boolean> | undefined,
  ),
  email: mergePreferences(
    preferences.email as Record<string, boolean> | undefined,
  ),
});

export const getNotificationPreferences = async (
  userId: mongoose.Types.ObjectId,
) => {
  const preferences = await NotificationPreference.findOneAndUpdate(
    { userId },
    {
      $setOnInsert: { userId },
    },
    {
      returnDocument: 'after',
      upsert: true,
      setDefaultsOnInsert: true,
    },
  );

  if (!preferences) {
    throw new Error('Unable to retrieve notification preferences');
  }

  return normalizePreferences(preferences);
};

export const updateNotificationPreferences = async (
  userId: mongoose.Types.ObjectId,
  input: UpdateNotificationPreferencesInput,
) => {
  const updates: Record<string, boolean> = {};

  for (const [category, enabled] of Object.entries(input.inApp ?? {})) {
    updates[`inApp.${category}`] = enabled;
  }

  for (const [category, enabled] of Object.entries(input.email ?? {})) {
    updates[`email.${category}`] = enabled;
  }

  if (Object.keys(updates).length === 0) {
    throw new Error('At least one notification preference must be provided');
  }

  const preferences = await NotificationPreference.findOneAndUpdate(
    { userId },
    {
      $set: updates,
      $setOnInsert: { userId },
    },
    {
      returnDocument: 'after',
      upsert: true,
      setDefaultsOnInsert: true,
      runValidators: true,
    },
  );

  if (!preferences) {
    throw new Error('Unable to update notification preferences');
  }

  return normalizePreferences(preferences);
};
