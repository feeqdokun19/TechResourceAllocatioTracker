import mongoose, { Schema } from 'mongoose';

export interface IRoleLimit {
  role: 'ADMIN' | 'MINI_ADMIN';
  limit: number;
  currentCount: number;
}

const roleLimitSchema = new Schema<IRoleLimit>(
  {
    role: {
      type: String,
      enum: ['ADMIN', 'MINI_ADMIN'],
      required: true,
      unique: true,
    },

    limit: {
      type: Number,
      required: true,
      min: 0,
    },

    currentCount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

const RoleLimit = mongoose.model<IRoleLimit>(
  'RoleLimit',
  roleLimitSchema,
);

export default RoleLimit;
