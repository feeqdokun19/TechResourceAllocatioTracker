
import mongoose, { Document, Schema } from 'mongoose';

export enum ActivityAction {
  PROJECT_CREATED = 'PROJECT_CREATED',
  PROJECT_UPDATED = 'PROJECT_UPDATED',
  ACCOUNT_ACTIVATED = 'ACCOUNT_ACTIVATED',
  ACCOUNT_SUSPENDED = 'ACCOUNT_SUSPENDED',
  ACCOUNT_DISABLED = 'ACCOUNT_DISABLED',
  ACCOUNT_RESTORED = 'ACCOUNT_RESTORED',
  DEPARTMENT_CREATED = 'DEPARTMENT_CREATED',
  DEPARTMENT_UPDATED = 'DEPARTMENT_UPDATED',
  DEPARTMENT_HEAD_APPOINTED = 'DEPARTMENT_HEAD_APPOINTED',
  DEPARTMENT_HEAD_REMOVED = 'DEPARTMENT_HEAD_REMOVED',
  ADMIN_ACCOUNT_CREATED = 'ADMIN_ACCOUNT_CREATED',
  PROFESSIONAL_PROFILE_UPDATED = 'PROFESSIONAL_PROFILE_UPDATED',
  PASSWORD_CHANGED = 'PASSWORD_CHANGED',
  PASSWORD_RESET = 'PASSWORD_RESET',

  PROJECT_PERMISSION_GRANTED = 'PROJECT_PERMISSION_GRANTED',
  PROJECT_PERMISSION_REVOKED = 'PROJECT_PERMISSION_REVOKED',

  PROJECT_MEMBER_ADDED = 'PROJECT_MEMBER_ADDED',
  PROJECT_MEMBER_REMOVED = 'PROJECT_MEMBER_REMOVED',

  PROJECT_PROGRESS_UPDATED = 'PROJECT_PROGRESS_UPDATED',

  TASK_CREATED = 'TASK_CREATED',
  TASK_UPDATED = 'TASK_UPDATED',
  TASK_STATUS_CHANGED = 'TASK_STATUS_CHANGED',

  TASK_ASSIGNMENT_CREATED = 'TASK_ASSIGNMENT_CREATED',
  TASK_ASSIGNMENT_UNASSIGNED = 'TASK_ASSIGNMENT_UNASSIGNED',
  TASK_ASSIGNMENT_STATUS_CHANGED = 'TASK_ASSIGNMENT_STATUS_CHANGED',
  TASK_ASSIGNMENT_SUBMITTED = 'TASK_ASSIGNMENT_SUBMITTED',

  TASK_APPROVAL_DELEGATION_GRANTED =
    'TASK_APPROVAL_DELEGATION_GRANTED',
  TASK_APPROVAL_DELEGATION_REVOKED =
    'TASK_APPROVAL_DELEGATION_REVOKED',

  TASK_APPROVED = 'TASK_APPROVED',
  TASK_REJECTED = 'TASK_REJECTED',
  RESOURCE_ALLOCATION_CREATED = 'RESOURCE_ALLOCATION_CREATED',
  RESOURCE_ALLOCATION_UPDATED = 'RESOURCE_ALLOCATION_UPDATED',
  RESOURCE_ALLOCATION_RELEASED = 'RESOURCE_ALLOCATION_RELEASED',
  RESOURCE_ALLOCATION_COMPLETED = 'RESOURCE_ALLOCATION_COMPLETED',
  SKILL_CREATED = 'SKILL_CREATED',
  SKILL_UPDATED = 'SKILL_UPDATED',
  EMPLOYEE_SKILL_ADDED = 'EMPLOYEE_SKILL_ADDED',
  EMPLOYEE_SKILL_UPDATED = 'EMPLOYEE_SKILL_UPDATED',
  EMPLOYEE_SKILL_REMOVED = 'EMPLOYEE_SKILL_REMOVED',
  EMPLOYEE_SKILL_VERIFIED = 'EMPLOYEE_SKILL_VERIFIED',
  EMPLOYEE_SKILL_REJECTED = 'EMPLOYEE_SKILL_REJECTED',
}

export interface IActivityLog extends Document {
  actorId: mongoose.Types.ObjectId;
  action: ActivityAction;
  resourceType: string;
  resourceId: mongoose.Types.ObjectId;
  targetUserId?: mongoose.Types.ObjectId | null;
  description: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}

const activityLogSchema = new Schema<IActivityLog>(
  {
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },

    action: {
      type: String,
      enum: Object.values(ActivityAction),
      required: true,
      immutable: true,
    },

    resourceType: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
    },

    resourceId: {
      type: Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },

    targetUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      immutable: true,
    },

    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
      immutable: true,
    },

    metadata: {
      type: Schema.Types.Mixed,
      default: {},
      immutable: true,
    },

    ipAddress: {
      type: String,
      trim: true,
      immutable: true,
    },

    userAgent: {
      type: String,
      trim: true,
      immutable: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'activitylogs',
  },
);

// Support audit history by actor and resource.
activityLogSchema.index({ actorId: 1, createdAt: -1 });
activityLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });
activityLogSchema.index({ action: 1, createdAt: -1 });
activityLogSchema.index({ targetUserId: 1, createdAt: -1 });

const ActivityLog = mongoose.model<IActivityLog>(
  'ActivityLog',
  activityLogSchema,
);

export default ActivityLog;
