import mongoose, {
  Document,
  Schema,
} from 'mongoose';

export enum SubmissionReviewStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export interface ITaskAssignmentSubmission extends Document {
  assignmentId: mongoose.Types.ObjectId;
  submittedBy: mongoose.Types.ObjectId;
  completionNote: string;
  evidenceLinks: string[];
  submittedAt: Date;

  reviewStatus: SubmissionReviewStatus;
  reviewedBy?: mongoose.Types.ObjectId | null;
  reviewedAt?: Date | null;
  rejectionReason?: string | null;
}

const taskAssignmentSubmissionSchema =
  new Schema<ITaskAssignmentSubmission>(
    {
      assignmentId: {
        type: Schema.Types.ObjectId,
        ref: 'TaskAssignment',
        required: true,
      },

      submittedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },

      completionNote: {
        type: String,
        required: true,
        trim: true,
        minlength: 1,
        maxlength: 5000,
      },

      evidenceLinks: {
        type: [String],
        required: true,
        validate: {
          validator: (links: string[]) =>
            Array.isArray(links) &&
            links.length > 0 &&
            links.every((link) => {
              try {
                const url = new URL(link);
                return (
                  url.protocol === 'http:' ||
                  url.protocol === 'https:'
                );
              } catch {
                return false;
              }
            }),
          message:
            'At least one valid HTTP or HTTPS evidence link is required.',
        },
      },

      submittedAt: {
        type: Date,
        required: true,
        default: Date.now,
      },

      reviewStatus: {
        type: String,
        enum: Object.values(SubmissionReviewStatus),
        required: true,
        default: SubmissionReviewStatus.PENDING,
      },

      reviewedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },

      reviewedAt: {
        type: Date,
        default: null,
      },

      rejectionReason: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  );

taskAssignmentSubmissionSchema.index(
  { assignmentId: 1, submittedAt: -1 },
  { name: 'assignment_submission_timeline' },
);

taskAssignmentSubmissionSchema.index(
  { reviewStatus: 1, submittedAt: 1 },
  { name: 'submission_review_queue' },
);

const TaskAssignmentSubmission =
  mongoose.model<ITaskAssignmentSubmission>(
    'TaskAssignmentSubmission',
    taskAssignmentSubmissionSchema,
  );

export default TaskAssignmentSubmission;
