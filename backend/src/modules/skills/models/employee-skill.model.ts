
import mongoose, { Document, Schema } from 'mongoose';

export enum CompetencyLevel {
  BEGINNER = 'BEGINNER',
  INTERMEDIATE = 'INTERMEDIATE',
  ADVANCED = 'ADVANCED',
  EXPERT = 'EXPERT',
}

export enum SkillVerificationStatus {
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
}

export enum SkillVerificationDecision {
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
}

export interface ISkillVerificationHistory {
  decision: SkillVerificationDecision;
  reviewedBy: mongoose.Types.ObjectId;
  reviewedAt: Date;
  note?: string;
  competencyLevel: CompetencyLevel;
}

export interface IEmployeeSkill extends Document {
  userId: mongoose.Types.ObjectId;
  skillId: mongoose.Types.ObjectId;
  competencyLevel: CompetencyLevel;
  verificationStatus: SkillVerificationStatus;
  verifiedBy?: mongoose.Types.ObjectId | null;
  verifiedAt?: Date | null;
  verificationNote?: string;
  verificationHistory: ISkillVerificationHistory[];
  notes?: string;
  removedAt?: Date | null;
  removedBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const verificationHistorySchema =
  new Schema<ISkillVerificationHistory>(
    {
      decision: {
        type: String,
        enum: Object.values(SkillVerificationDecision),
        required: true,
      },

      reviewedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },

      reviewedAt: {
        type: Date,
        required: true,
      },

      note: {
        type: String,
        trim: true,
        maxlength: 1000,
      },

      competencyLevel: {
        type: String,
        enum: Object.values(CompetencyLevel),
        required: true,
      },
    },
    {
      _id: false,
      versionKey: false,
    },
  );

const employeeSkillSchema = new Schema<IEmployeeSkill>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },

    skillId: {
      type: Schema.Types.ObjectId,
      ref: 'Skill',
      required: true,
      immutable: true,
    },

    competencyLevel: {
      type: String,
      enum: Object.values(CompetencyLevel),
      required: true,
    },

    verificationStatus: {
      type: String,
      enum: Object.values(SkillVerificationStatus),
      default: SkillVerificationStatus.PENDING,
      required: true,
    },

    verifiedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    verifiedAt: {
      type: Date,
      default: null,
    },

    verificationNote: {
      type: String,
      trim: true,
      maxlength: 1000,
    },

    verificationHistory: {
      type: [verificationHistorySchema],
      default: [],
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
    },

    removedAt: {
      type: Date,
      default: null,
    },

    removedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'employee_skills',
  },
);

employeeSkillSchema.index(
  { userId: 1, skillId: 1 },
  { unique: true },
);

employeeSkillSchema.index({
  userId: 1,
  verificationStatus: 1,
  removedAt: 1,
});

employeeSkillSchema.index({
  skillId: 1,
  verificationStatus: 1,
  removedAt: 1,
});

const EmployeeSkill = mongoose.model<IEmployeeSkill>(
  'EmployeeSkill',
  employeeSkillSchema,
);

export default EmployeeSkill;
