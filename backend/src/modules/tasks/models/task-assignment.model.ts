import mongoose, { Document, Schema } from 'mongoose';

export enum TaskAssignmentStatus {
  ASSIGNED = 'ASSIGNED',
  IN_PROGRESS = 'IN_PROGRESS',
  BLOCKED = 'BLOCKED',
  SUBMITTED = 'SUBMITTED',
  COMPLETED = 'COMPLETED',
  REJECTED = 'REJECTED',
}

export interface ITaskAssignment extends Document {
  taskId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  assignedBy: mongoose.Types.ObjectId;

  status: TaskAssignmentStatus;

  estimatedHours?: number | null;
  actualHours: number;

  assignedAt: Date;
  submittedAt?: Date | null;
  completedAt?: Date | null;

  rejectionReason?: string | null;
  rejectedAt?: Date | null;

  unassignedAt?: Date | null;
  unassignedBy?: mongoose.Types.ObjectId | null;
  unassignmentReason?: string | null;
}

const taskAssignmentSchema = new Schema<ITaskAssignment>(
  {
    taskId: {
      type: Schema.Types.ObjectId,
      ref: 'Task',
      required: true,
    },

    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    assignedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    status: {
      type: String,
      enum: Object.values(TaskAssignmentStatus),
      required: true,
      default: TaskAssignmentStatus.ASSIGNED,
    },

    estimatedHours: {
      type: Number,
      min: 0,
      max: 10000,
      default: null,
    },

    actualHours: {
      type: Number,
      min: 0,
      max: 10000,
      default: 0,
      required: true,
    },

    assignedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },

    submittedAt: {
      type: Date,
      default: null,
    },

    completedAt: {
      type: Date,
      default: null,
    },

    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },

    rejectedAt: {
      type: Date,
      default: null,
    },

    unassignedAt: {
      type: Date,
      default: null,
    },

    unassignedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    unassignmentReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Allow only one current assignment per task and developer.
// Historical assignments remain available after unassignment.
taskAssignmentSchema.index(
  { taskId: 1, userId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      unassignedAt: null,
    },
    name: 'unique_active_task_developer_assignment',
  },
);

// Support task-level and developer-level assignment queries.
taskAssignmentSchema.index({ taskId: 1, status: 1 });
taskAssignmentSchema.index({ userId: 1, status: 1 });
taskAssignmentSchema.index({ assignedBy: 1, assignedAt: -1 });

const TaskAssignment = mongoose.model<ITaskAssignment>(
  'TaskAssignment',
  taskAssignmentSchema,
);

export default TaskAssignment;