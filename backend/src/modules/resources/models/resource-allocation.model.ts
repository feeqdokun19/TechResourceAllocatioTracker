
import mongoose, { Document, Schema } from 'mongoose';

export enum ResourceAllocationStatus {
  ACTIVE = 'ACTIVE',
  RELEASED = 'RELEASED',
  COMPLETED = 'COMPLETED',
}

export interface IResourceAllocation extends Document {
  userId: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;

  allocatedHours: number;
  startDate: Date;
  endDate: Date;

  status: ResourceAllocationStatus;

  createdBy: mongoose.Types.ObjectId;
  releasedBy?: mongoose.Types.ObjectId | null;
  releasedAt?: Date | null;
  releaseReason?: string | null;

  completedBy?: mongoose.Types.ObjectId | null;
  completedAt?: Date | null;
}

const resourceAllocationSchema = new Schema<IResourceAllocation>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
    },

    allocatedHours: {
      type: Number,
      required: true,
      min: 0.01,
      max: 168,
    },

    startDate: {
      type: Date,
      required: true,
    },

    endDate: {
      type: Date,
      required: true,
    },

    status: {
      type: String,
      enum: Object.values(ResourceAllocationStatus),
      required: true,
      default: ResourceAllocationStatus.ACTIVE,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    releasedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    releasedAt: {
      type: Date,
      default: null,
    },

    releaseReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    completedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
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

// Support employee workload queries across date ranges.
resourceAllocationSchema.index({
  userId: 1,
  status: 1,
  startDate: 1,
  endDate: 1,
});

// Support project allocation queries.
resourceAllocationSchema.index({
  projectId: 1,
  status: 1,
});

// Support allocation audit/history queries.
resourceAllocationSchema.index({
  createdBy: 1,
  createdAt: -1,
});

const ResourceAllocation = mongoose.model<IResourceAllocation>(
  'ResourceAllocation',
  resourceAllocationSchema,
);

export default ResourceAllocation;
