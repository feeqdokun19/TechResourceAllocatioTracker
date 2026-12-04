import mongoose, { Document, Schema } from 'mongoose';

import { NotificationCategory } from './notification.model.js';

export interface INotificationPreference extends Document {
  userId: mongoose.Types.ObjectId;
  inApp: Record<NotificationCategory, boolean>;
  email: Record<NotificationCategory, boolean>;
}

const defaultCategoryPreferences = (): Record<
  NotificationCategory,
  boolean
> => ({
  [NotificationCategory.PROJECTS]: true,
  [NotificationCategory.TASKS]: true,
  [NotificationCategory.RESOURCE_ALLOCATIONS]: true,
  [NotificationCategory.SKILLS]: true,
  [NotificationCategory.SYSTEM]: true,
});

const notificationPreferenceSchema = new Schema<INotificationPreference>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      immutable: true,
    },
    inApp: {
      type: Schema.Types.Mixed,
      default: defaultCategoryPreferences,
    },
    email: {
      type: Schema.Types.Mixed,
      default: defaultCategoryPreferences,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'notification_preferences',
  },
);

const NotificationPreference = mongoose.model<INotificationPreference>(
  'NotificationPreference',
  notificationPreferenceSchema,
);

export default NotificationPreference;
