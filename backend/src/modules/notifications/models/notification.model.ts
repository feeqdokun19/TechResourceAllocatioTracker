import mongoose, { Document, Schema } from 'mongoose';

export enum NotificationCategory {
  PROJECTS = 'PROJECTS',
  TASKS = 'TASKS',
  RESOURCE_ALLOCATIONS = 'RESOURCE_ALLOCATIONS',
  SKILLS = 'SKILLS',
  SYSTEM = 'SYSTEM',
}

export enum NotificationEventType {
  PROJECT_MEMBER_ADDED = 'PROJECT_MEMBER_ADDED',
  PROJECT_MEMBER_REMOVED = 'PROJECT_MEMBER_REMOVED',
  PROJECT_PERMISSION_GRANTED = 'PROJECT_PERMISSION_GRANTED',
  PROJECT_PERMISSION_REVOKED = 'PROJECT_PERMISSION_REVOKED',
  PASSWORD_RESET_REQUESTED = 'PASSWORD_RESET_REQUESTED',

  TASK_ASSIGNMENT_CREATED = 'TASK_ASSIGNMENT_CREATED',
  TASK_ASSIGNMENT_UNASSIGNED = 'TASK_ASSIGNMENT_UNASSIGNED',
  TASK_ASSIGNMENT_STATUS_CHANGED = 'TASK_ASSIGNMENT_STATUS_CHANGED',
  TASK_ASSIGNMENT_SUBMITTED = 'TASK_ASSIGNMENT_SUBMITTED',
  TASK_SUBMITTED = 'TASK_SUBMITTED',
  TASK_STATUS_CHANGED = 'TASK_STATUS_CHANGED',
  TASK_APPROVED = 'TASK_APPROVED',
  TASK_REJECTED = 'TASK_REJECTED',

  TASK_APPROVAL_DELEGATION_GRANTED = 'TASK_APPROVAL_DELEGATION_GRANTED',
  TASK_APPROVAL_DELEGATION_REVOKED = 'TASK_APPROVAL_DELEGATION_REVOKED',

  RESOURCE_ALLOCATION_CREATED = 'RESOURCE_ALLOCATION_CREATED',
  RESOURCE_ALLOCATION_UPDATED = 'RESOURCE_ALLOCATION_UPDATED',
  RESOURCE_ALLOCATION_RELEASED = 'RESOURCE_ALLOCATION_RELEASED',
  RESOURCE_ALLOCATION_COMPLETED = 'RESOURCE_ALLOCATION_COMPLETED',

  EMPLOYEE_SKILL_ADDED = 'EMPLOYEE_SKILL_ADDED',
  EMPLOYEE_SKILL_UPDATED = 'EMPLOYEE_SKILL_UPDATED',
  EMPLOYEE_SKILL_REMOVED = 'EMPLOYEE_SKILL_REMOVED',
  EMPLOYEE_SKILL_VERIFIED = 'EMPLOYEE_SKILL_VERIFIED',
  EMPLOYEE_SKILL_REJECTED = 'EMPLOYEE_SKILL_REJECTED',
}

export interface INotification extends Document {
  recipientId: mongoose.Types.ObjectId;
  category: NotificationCategory;
  eventType: NotificationEventType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: mongoose.Types.ObjectId;
  actionUrl?: string;
  metadata: Record<string, unknown>;
  readAt: Date | null;
  archivedAt: Date | null;
  idempotencyKey: string;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    category: {
      type: String,
      enum: Object.values(NotificationCategory),
      required: true,
    },
    eventType: {
      type: String,
      enum: Object.values(NotificationEventType),
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    entityType: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    entityId: {
      type: Schema.Types.ObjectId,
    },
    actionUrl: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    readAt: {
      type: Date,
      default: null,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
      immutable: true,
    },
  },
  {
    timestamps: {
      createdAt: true,
      updatedAt: false,
    },
    versionKey: false,
    collection: 'notifications',
  },
);

notificationSchema.index({
  recipientId: 1,
  createdAt: -1,
});

notificationSchema.index({
  recipientId: 1,
  readAt: 1,
  createdAt: -1,
});

notificationSchema.index({
  recipientId: 1,
  archivedAt: 1,
  createdAt: -1,
});

notificationSchema.index(
  {
    recipientId: 1,
    idempotencyKey: 1,
  },
  {
    unique: true,
  },
);

const Notification = mongoose.model<INotification>(
  'Notification',
  notificationSchema,
);

export default Notification;
