import mongoose, { Document, Schema } from "mongoose";

export enum UserRole {
  SUPER_ADMIN = "SUPER_ADMIN",
  ADMIN = "ADMIN",
  MINI_ADMIN = "MINI_ADMIN",
  RESOURCE_MANAGER = "RESOURCE_MANAGER",
  DEVELOPER = "DEVELOPER",
  STAKEHOLDER = "STAKEHOLDER",
}

export enum AccountStatus {
  PENDING = "PENDING",
  ACTIVE = "ACTIVE",
  SUSPENDED = "SUSPENDED",
  DISABLED = "DISABLED",
}

export enum EmploymentStatus {
  ACTIVE = "ACTIVE",
  INACTIVE = "INACTIVE",
  TERMINATED = "TERMINATED",
}

export enum AvailabilityStatus {
  FREE = "FREE",
  PARTIALLY_ALLOCATED = "PARTIALLY_ALLOCATED",
  FULLY_ALLOCATED = "FULLY_ALLOCATED",
  OVERALLOCATED = "OVERALLOCATED",
  OOO = "OOO",
}

export enum ManagerScope {
  CENTRAL = "CENTRAL",
  DEPARTMENTAL = "DEPARTMENTAL",
}

export interface IProfessionalEducation {
  institution: string;
  qualification: string;
  fieldOfStudy?: string;
  startYear?: number;
  endYear?: number;
}

export interface IProfessionalCertification {
  name: string;
  issuingOrganization: string;
  issueDate?: Date;
  expiryDate?: Date | null;
  credentialId?: string;
}

export interface IProfessionalProfile {
  professionalSummary?: string;
  yearsOfExperience?: number;
  highestQualification?: string;
  education: IProfessionalEducation[];
  certifications: IProfessionalCertification[];
  profileCompletedAt?: Date | null;
}

export interface IUser extends Document {
  createdAt: Date;
  updatedAt: Date;
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  employeeId: string;

  departmentId?: mongoose.Types.ObjectId | null;
  role: UserRole;
  designation: string;
  professionalProfile?: IProfessionalProfile;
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

  tokenVersion: number;
  mustChangePassword: boolean;
}

const professionalEducationSchema = new Schema<IProfessionalEducation>(
  {
    institution: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },

    qualification: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },

    fieldOfStudy: {
      type: String,
      trim: true,
      maxlength: 150,
      default: undefined,
    },

    startYear: {
      type: Number,
      min: 1900,
      max: 2100,
      default: undefined,
    },

    endYear: {
      type: Number,
      min: 1900,
      max: 2100,
      default: undefined,
    },
  },
  { _id: true },
);

const professionalCertificationSchema = new Schema<IProfessionalCertification>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },

    issuingOrganization: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },

    issueDate: {
      type: Date,
      default: undefined,
    },

    expiryDate: {
      type: Date,
      default: null,
    },

    credentialId: {
      type: String,
      trim: true,
      maxlength: 100,
      default: undefined,
    },
  },
  { _id: true },
);

const professionalProfileSchema = new Schema<IProfessionalProfile>(
  {
    professionalSummary: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },

    yearsOfExperience: {
      type: Number,
      min: 0,
      max: 80,
      default: undefined,
    },

    highestQualification: {
      type: String,
      trim: true,
      maxlength: 150,
      default: "",
    },

    education: {
      type: [professionalEducationSchema],
      default: [],
    },

    certifications: {
      type: [professionalCertificationSchema],
      default: [],
    },

    profileCompletedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false },
);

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
      ref: "Department",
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

    professionalProfile: {
      type: professionalProfileSchema,
      default: () => ({}),
    },

    managerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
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
      ref: "User",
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
      min: Number.MIN_VALUE,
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

    tokenVersion: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    mustChangePassword: {
      type: Boolean,
      required: true,
      default: false,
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
    name: "unique_super_admin_role",
  },
);

const User = mongoose.model<IUser>("User", userSchema);

export default User;
