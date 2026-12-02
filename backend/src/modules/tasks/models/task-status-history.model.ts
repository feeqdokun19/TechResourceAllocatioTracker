import mongoose, {
  Schema,
  type Document,
  type Model,
} from 'mongoose';

import { TaskStatus } from './task.model.js';

export interface ITaskStatusHistory extends Document {
  taskId: mongoose.Types.ObjectId;
  previousStatus: TaskStatus;
  newStatus: TaskStatus;
  changedBy: mongoose.Types.ObjectId;
  reason: string | null;
  changedAt: Date;
}

const taskStatusHistorySchema =
  new Schema<ITaskStatusHistory>(
    {
      taskId: {
        type: Schema.Types.ObjectId,
        ref: 'Task',
        required: true,
      },

      previousStatus: {
        type: String,
        enum: Object.values(TaskStatus),
        required: true,
      },

      newStatus: {
        type: String,
        enum: Object.values(TaskStatus),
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

taskStatusHistorySchema.index(
  { taskId: 1, changedAt: -1 },
  { name: 'task_status_history_timeline' },
);

taskStatusHistorySchema.index(
  { changedBy: 1, changedAt: -1 },
  { name: 'task_status_history_actor' },
);

const TaskStatusHistory: Model<ITaskStatusHistory> =
  mongoose.model<ITaskStatusHistory>(
    'TaskStatusHistory',
    taskStatusHistorySchema,
  );

export default TaskStatusHistory;