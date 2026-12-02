import mongoose, {
  Document,
  Schema,
} from 'mongoose';

import {
  TaskAssignmentStatus,
} from './task-assignment.model.js';

export interface ITaskAssignmentStatusHistory
  extends Document {
  assignmentId: mongoose.Types.ObjectId;
  previousStatus: TaskAssignmentStatus | null;
  newStatus: TaskAssignmentStatus;
  changedBy: mongoose.Types.ObjectId;
  reason: string | null;
  changedAt: Date;
}

const taskAssignmentStatusHistorySchema =
  new Schema<ITaskAssignmentStatusHistory>(
    {
      assignmentId: {
        type: Schema.Types.ObjectId,
        ref: 'TaskAssignment',
        required: true,
      },

      previousStatus: {
        type: String,
        enum: Object.values(TaskAssignmentStatus),
        default: null,
      },

      newStatus: {
        type: String,
        enum: Object.values(TaskAssignmentStatus),
        required: true,
      },

      changedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },

      reason: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: null,
      },

      changedAt: {
        type: Date,
        required: true,
        default: Date.now,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  );

taskAssignmentStatusHistorySchema.index(
  { assignmentId: 1, changedAt: -1 },
  { name: 'assignment_status_history_timeline' },
);

taskAssignmentStatusHistorySchema.index(
  { changedBy: 1, changedAt: -1 },
  { name: 'assignment_status_history_actor' },
);

const TaskAssignmentStatusHistory =
  mongoose.model<ITaskAssignmentStatusHistory>(
    'TaskAssignmentStatusHistory',
    taskAssignmentStatusHistorySchema,
  );

export default TaskAssignmentStatusHistory;
