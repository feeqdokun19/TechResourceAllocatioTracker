import mongoose, { Document, Schema } from 'mongoose';

export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  MINI_ADMIN = 'MINI_ADMIN',
  RESOURCE_MANAGER = 'RESOURCE_MANAGER',
  DEVELOPER = 'DEVELOPER',
  STAKEHOLDER = 'STAKEHOLDER',
}

export enum AccountStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  DISABLED = 'DISABLED',
}

export enum EmploymentStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  TERMINATED = 'TERMINATED',
}

export enum AvailabilityStatus {
  FREE = 'FREE',
  PARTIALLY_ALLOCATED = 'PARTIALLY_ALLOCATED',
  FULLY_ALLOCATED = 'FULLY_ALLOCATED',
  OVERALLOCATED = 'OVERALLOCATED',
  OOO = 'OOO',
}

export enum ManagerScope {
  CENTRAL = 'CENTRAL',
  DEPARTMENTAL = 'DEPARTMENTAL',
}

export interface IUser extends Document {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  employeeId: string;

  departmentId?: mongoose.Types.ObjectId | null;
  role: UserRole;
  designation: string;
managerId?: mongoose.Types.ObjectId | null;

  managerScope?: ManagerScope;

  accountStatus: AccountStatus;
  employmentStatus: EmploymentStatus;
  availabilityStatus: AvailabilityStatus;

  activatedBy?: mongoose.Types.ObjectId | null;
  activatedAt?: Date | null;

  weeklyCapacityHours: number;
  allocationRevision: number;

  lastLoginAt?: Date;
  passwordChangedAt?: Date;
}

const userSchema = new Schema<IUser>(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },

    lastName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    employeeId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
    },

    role: {
      type: String,
      enum: Object.values(UserRole),
      required: true,
      default: UserRole.DEVELOPER,
    },

    designation: {
      type: String,
      required: true,
      trim: true,
    },

    managerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    managerScope: {
      type: String,
      enum: Object.values(ManagerScope),
      default: undefined,
    },

    accountStatus: {
      type: String,
      enum: Object.values(AccountStatus),
      default: AccountStatus.PENDING,
    },

        activatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    activatedAt: {
      type: Date,
      default: null,
    },

    employmentStatus: {
      type: String,
      enum: Object.values(EmploymentStatus),
      default: EmploymentStatus.ACTIVE,
    },

    availabilityStatus: {
      type: String,
      enum: Object.values(AvailabilityStatus),
      default: AvailabilityStatus.FREE,
    },

    weeklyCapacityHours: {
      type: Number,
      required: true,
      default: 40,
      min: 0,
      max: 168,
    },

    allocationRevision: {
  type: Number,
  required: true,
  default: 0,
  min: 0,
  select: false,
},

    lastLoginAt: {
      type: Date,
      default: null,
    },

    passwordChangedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Indexes
userSchema.index({ departmentId: 1, role: 1 });
userSchema.index({ accountStatus: 1, employmentStatus: 1 });
userSchema.index({ managerId: 1 });

userSchema.index(
  { role: 1 },
  {
    unique: true,
    partialFilterExpression: {
      role: UserRole.SUPER_ADMIN,
    },
    name: 'unique_super_admin_role',
  },
);


const User = mongoose.model<IUser>('User', userSchema);

export default User;
