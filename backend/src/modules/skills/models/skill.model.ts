
import mongoose, { Document, Schema } from 'mongoose';

export enum SkillStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export enum SkillCategory {
  PROGRAMMING_LANGUAGE = 'PROGRAMMING_LANGUAGE',
  FRAMEWORK = 'FRAMEWORK',
  DATABASE = 'DATABASE',
  CLOUD = 'CLOUD',
  DEVOPS = 'DEVOPS',
  SECURITY = 'SECURITY',
  DESIGN = 'DESIGN',
  TESTING = 'TESTING',
  TOOL = 'TOOL',
  SOFT_SKILL = 'SOFT_SKILL',
  DOMAIN_KNOWLEDGE = 'DOMAIN_KNOWLEDGE',
  OTHER = 'OTHER',
}

export interface ISkill extends Document {
  name: string;
  normalizedName: string;
  category: SkillCategory;
  description?: string;
  status: SkillStatus;
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const skillSchema = new Schema<ISkill>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    normalizedName: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },

    category: {
      type: String,
      enum: Object.values(SkillCategory),
      required: true,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 1000,
    },

    status: {
      type: String,
      enum: Object.values(SkillStatus),
      default: SkillStatus.ACTIVE,
      required: true,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },

    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'skills',
  },
);

skillSchema.index(
  { normalizedName: 1 },
  { unique: true },
);

skillSchema.index({ category: 1, status: 1 });

skillSchema.pre('validate', function () {
  if (this.isNew || this.isModified('name')) {
    this.normalizedName = this.name.trim().toLowerCase();
  }
});

const Skill = mongoose.model<ISkill>('Skill', skillSchema);

export default Skill;
