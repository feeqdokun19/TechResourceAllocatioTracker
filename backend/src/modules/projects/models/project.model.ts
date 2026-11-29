
import mongoose, { Document, Schema } from 'mongoose';

export enum ProjectStatus {
  PLANNING = 'PLANNING',
  ACTIVE = 'ACTIVE',
  ON_HOLD = 'ON_HOLD',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum ProjectPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export interface IProjectMember {
  userId: mongoose.Types.ObjectId;
  addedBy: mongoose.Types.ObjectId;
  addedAt: Date;
}

export interface IProject extends Document {
  name: string;
  code: string;
  description?: string;

  departmentId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;

  startDate: Date;
  targetEndDate: Date;
  actualEndDate?: Date | null;

  status: ProjectStatus;
  priority: ProjectPriority;
  progress: number;

  projectMembers: IProjectMember[];
}

const projectMemberSchema = new Schema<IProjectMember>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    addedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    addedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    _id: false,
  },
);

const projectSchema = new Schema<IProject>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 30,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },

    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
    },

    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    startDate: {
      type: Date,
      required: true,
    },

    targetEndDate: {
      type: Date,
      required: true,
    },

    actualEndDate: {
      type: Date,
      default: null,
    },

    status: {
      type: String,
      enum: Object.values(ProjectStatus),
      required: true,
      default: ProjectStatus.PLANNING,
    },

    priority: {
      type: String,
      enum: Object.values(ProjectPriority),
      required: true,
      default: ProjectPriority.MEDIUM,
    },

    progress: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
      required: true,
    },

    projectMembers: {
      type: [projectMemberSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Indexes
projectSchema.index({ departmentId: 1, status: 1 });
projectSchema.index({ ownerId: 1, status: 1 });
projectSchema.index({ createdBy: 1 });
projectSchema.index({ 'projectMembers.userId': 1 });

const Project = mongoose.model<IProject>(
  'Project',
  projectSchema,
);

export default Project;
