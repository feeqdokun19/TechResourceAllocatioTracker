import mongoose, { Document, Schema } from 'mongoose';

export interface ITaskApprovalDelegation extends Document {
  projectId: mongoose.Types.ObjectId;
  delegatedUserId: mongoose.Types.ObjectId;

  grantedBy: mongoose.Types.ObjectId;
  grantedAt: Date;

  revokedAt?: Date | null;
  revokedBy?: mongoose.Types.ObjectId | null;
  revocationReason?: string | null;
}

const taskApprovalDelegationSchema =
  new Schema<ITaskApprovalDelegation>(
    {
      projectId: {
        type: Schema.Types.ObjectId,
        ref: 'Project',
        required: true,
      },

      delegatedUserId: {
        type: Schema.Types.ObjectId,
        ref: 'User',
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

      revokedAt: {
        type: Date,
        default: null,
      },

      revokedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },

      revocationReason: {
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

// Only one active delegation per project and delegated user.
// Revoked delegation records remain available for audit history.
taskApprovalDelegationSchema.index(
  { projectId: 1, delegatedUserId: 1 },
  {
    unique: true,
  partialFilterExpression: {
    revokedAt: null,
  },
    name: 'unique_active_project_approval_delegation',
  },
);

// Support project-level and delegated-user-level lookups.
taskApprovalDelegationSchema.index({
  projectId: 1,
  revokedAt: 1,
});

taskApprovalDelegationSchema.index({
  delegatedUserId: 1,
  revokedAt: 1,
});

taskApprovalDelegationSchema.index({
  grantedBy: 1,
  grantedAt: -1,
});

const TaskApprovalDelegation =
  mongoose.model<ITaskApprovalDelegation>(
    'TaskApprovalDelegation',
    taskApprovalDelegationSchema,
  );

export default TaskApprovalDelegation;
