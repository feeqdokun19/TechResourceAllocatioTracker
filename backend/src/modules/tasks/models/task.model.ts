import mongoose, { Document, Schema } from 'mongoose';

export enum TaskStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  BLOCKED = 'BLOCKED',
  AWAITING_APPROVAL = 'AWAITING_APPROVAL',
  DONE = 'DONE',
}

export enum TaskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export interface ITask extends Document {
  projectId: mongoose.Types.ObjectId;
  parentTaskId?: mongoose.Types.ObjectId | null;

  title: string;
  description?: string;

  createdBy: mongoose.Types.ObjectId;

  priority: TaskPriority;
  status: TaskStatus;

  estimatedHours?: number | null;
  dueDate?: Date | null;
  completedAt?: Date | null;
}

const taskSchema = new Schema<ITask>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
    },

    parentTaskId: {
      type: Schema.Types.ObjectId,
      ref: 'Task',
      default: null,
    },

    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 150,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    priority: {
      type: String,
      enum: Object.values(TaskPriority),
      required: true,
      default: TaskPriority.MEDIUM,
    },

    status: {
      type: String,
      enum: Object.values(TaskStatus),
      required: true,
      default: TaskStatus.TODO,
    },

    estimatedHours: {
      type: Number,
      min: 0,
      max: 10000,
      default: null,
    },

    dueDate: {
      type: Date,
      default: null,
    },

    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Indexes
taskSchema.index({ projectId: 1, status: 1 });
taskSchema.index({ parentTaskId: 1 });
taskSchema.index({ createdBy: 1, createdAt: -1 });
taskSchema.index({ projectId: 1, parentTaskId: 1 });

const Task = mongoose.model<ITask>('Task', taskSchema);

export default Task;
