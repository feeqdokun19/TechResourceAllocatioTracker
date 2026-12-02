
import mongoose, { Document, Schema } from 'mongoose';

export enum ProjectPermission {
  VIEW_PROJECT = 'VIEW_PROJECT',
  UPDATE_PROJECT_DETAILS = 'UPDATE_PROJECT_DETAILS',
  UPDATE_PROJECT_PROGRESS = 'UPDATE_PROJECT_PROGRESS',
  MANAGE_PROJECT_MEMBERS = 'MANAGE_PROJECT_MEMBERS',
  MANAGE_TASKS = 'MANAGE_TASKS',
  APPROVE_TASKS = 'APPROVE_TASKS',
}


export interface IProjectPermission extends Document {
  projectId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  permission: ProjectPermission;
  grantedBy: mongoose.Types.ObjectId;
  grantedAt: Date;
  revokedBy?: mongoose.Types.ObjectId | null;
  revokedAt?: Date | null;
  revocationReason?: string;
}

const projectPermissionSchema = new Schema<IProjectPermission>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
    },

    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    permission: {
      type: String,
      enum: Object.values(ProjectPermission),
      required: true,
    },

    grantedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    grantedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },

    revokedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    revokedAt: {
      type: Date,
      default: null,
    },

    revocationReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'projectpermissions',
  },
);

// Prevent duplicate active grants for the same user,
// project and permission.
projectPermissionSchema.index(
  {
    projectId: 1,
    userId: 1,
    permission: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      revokedAt: null,
    },
    name: 'unique_active_project_permission',
  },
);

// Support permission lookup by user and project.
projectPermissionSchema.index({
  userId: 1,
  projectId: 1,
  revokedAt: 1,
});

// Support permission history and audit investigations.
projectPermissionSchema.index({
  projectId: 1,
  grantedAt: -1,
});

const ProjectPermissionModel =
  mongoose.model<IProjectPermission>(
    'ProjectPermission',
    projectPermissionSchema,
  );

export default ProjectPermissionModel;
