import mongoose, { Document, Schema } from 'mongoose';

export enum DepartmentStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export interface IDepartment extends Document {
  name: string;
  code: string;
  description?: string;
  headOfDepartmentId?: mongoose.Types.ObjectId | null;
  status: DepartmentStatus;
}

const departmentSchema = new Schema<IDepartment>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 15,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },

    headOfDepartmentId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    status: {
      type: String,
      enum: Object.values(DepartmentStatus),
      default: DepartmentStatus.ACTIVE,
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

departmentSchema.index({ name: 1 });

// Ensure one user cannot head multiple departments.
departmentSchema.index(
  { headOfDepartmentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      headOfDepartmentId: { $type: 'objectId' },
    },
    name: 'unique_department_head',
  },
);

const Department = mongoose.model<IDepartment>(
  'Department',
  departmentSchema,
);

export default Department;