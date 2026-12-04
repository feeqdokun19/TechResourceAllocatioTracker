import mongoose, { Document, Schema } from 'mongoose';

import { NotificationEventType } from './notification.model.js';

export enum EmailOutboxStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SENT = 'SENT',
  FAILED = 'FAILED',
}

export interface IEmailOutbox extends Document {
  userId: mongoose.Types.ObjectId;
  recipientEmail: string;
  eventType: NotificationEventType;
  subject: string;
  template: string;
  payload: Record<string, unknown>;
  status: EmailOutboxStatus;
  retryCount: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  lockedAt: Date | null;
  lockedBy: string | null;
  providerMessageId: string | null;
  lastError: string | null;
  sentAt: Date | null;
  idempotencyKey: string;
  createdAt: Date;
}

const emailOutboxSchema = new Schema<IEmailOutbox>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    recipientEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      immutable: true,
    },
    eventType: {
      type: String,
      enum: Object.values(NotificationEventType),
      required: true,
      immutable: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    template: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    payload: {
      type: Schema.Types.Mixed,
      required: true,
      default: {},
    },
    status: {
      type: String,
      enum: Object.values(EmailOutboxStatus),
      default: EmailOutboxStatus.PENDING,
      required: true,
    },
    retryCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: 5,
      min: 1,
      max: 10,
    },
    nextAttemptAt: {
      type: Date,
      default: Date.now,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    lockedBy: {
      type: String,
      default: null,
      maxlength: 150,
    },
    providerMessageId: {
      type: String,
      default: null,
      maxlength: 500,
    },
    lastError: {
      type: String,
      default: null,
      maxlength: 4000,
    },
    sentAt: {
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
      updatedAt: true,
    },
    versionKey: false,
    collection: 'email_outbox',
  },
);

emailOutboxSchema.index({
  status: 1,
  nextAttemptAt: 1,
  createdAt: 1,
});

emailOutboxSchema.index({
  status: 1,
  lockedAt: 1,
});

emailOutboxSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });

const EmailOutbox = mongoose.model<IEmailOutbox>(
  'EmailOutbox',
  emailOutboxSchema,
);

export default EmailOutbox;
