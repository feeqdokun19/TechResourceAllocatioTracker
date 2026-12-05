
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User, {
  UserRole,
  IUser,
  AccountStatus,
  EmploymentStatus,
  AvailabilityStatus,
  ManagerScope,
} from '../models/user.model.js';

import { ActivityAction } from '../../audit/models/activity-log.model.js';
import { createActivityLog } from '../../audit/services/activity-log.service.js';

import Department, {
  DepartmentStatus,
} from '../../departments/models/department.model.js';

import type {
  CreateAdministrativeUserInput,
} from '../validators/user.validator.js';

import {
  reserveRoleSlot,
} from './role-limit.service.js';

const SALT_ROUNDS = 12;

/**
 * Roles that each administrative creator is permitted to create.
 */
const CREATION_PERMISSIONS: Partial<
  Record<UserRole, UserRole[]>
> = {
  [UserRole.SUPER_ADMIN]: [
    UserRole.ADMIN,
    UserRole.MINI_ADMIN,
    UserRole.RESOURCE_MANAGER,
    UserRole.DEVELOPER,
    UserRole.STAKEHOLDER,
  ],

  [UserRole.ADMIN]: [
    UserRole.RESOURCE_MANAGER,
    UserRole.DEVELOPER,
    UserRole.STAKEHOLDER,
  ],
};

/**
 * Creates an administrative user account.
 *
 * Role permissions are checked against the authenticated creator.
 * Role limits and account creation are handled in one transaction.
 */
export const createAdministrativeUser = async (
  input: CreateAdministrativeUserInput,
  creatorRole: UserRole,
  creatorId: string,
) => {
  const permittedRoles =
    CREATION_PERMISSIONS[creatorRole] ?? [];

  if (!permittedRoles.includes(input.role as UserRole)) {
    throw new Error(
      'You do not have permission to create this user role.',
    );
  }

  // Validate department ID format.
  if (
    input.departmentId &&
    !mongoose.isValidObjectId(input.departmentId)
  ) {
    throw new Error('Invalid department ID');
  }

  // Hash the password before opening the transaction.
  const passwordHash = await bcrypt.hash(
    input.password,
    SALT_ROUNDS,
  );

  const session = await mongoose.startSession();

  // let createdUser: IUser | null = null;

  try {
    const createdUser = await session.withTransaction(async () => {
      // Check for existing email or employee ID.
      const existingUser = await User.findOne({
        $or: [
          { email: input.email },
          { employeeId: input.employeeId },
        ],
      }).session(session);

      if (existingUser) {
        if (existingUser.email === input.email) {
          throw new Error(
            'A user with this email already exists',
          );
        }

        if (existingUser.employeeId === input.employeeId) {
          throw new Error(
            'This employee ID is already registered',
          );
        }
      }

      let departmentId: mongoose.Types.ObjectId | null = null;

      if (input.departmentId) {
        const department = await Department.findOne({
          _id: input.departmentId,
          status: DepartmentStatus.ACTIVE,
        }).session(session);

        if (!department) {
          throw new Error(
            'Department does not exist or is inactive',
          );
        }

        departmentId = department._id;
      }

      // Enforce Resource Manager department rules.
      if (
        input.role === UserRole.RESOURCE_MANAGER &&
        input.managerScope === ManagerScope.CENTRAL &&
        departmentId !== null
      ) {
        throw new Error(
          'Central Resource Managers cannot belong to a department',
        );
      }

      if (
        input.role === UserRole.RESOURCE_MANAGER &&
        input.managerScope === ManagerScope.DEPARTMENTAL &&
        departmentId === null
      ) {
        throw new Error(
          'A department is required for Departmental Resource Managers',
        );
      }

      // Reserve limited administrative roles transactionally.
      if (
        input.role === UserRole.ADMIN ||
        input.role === UserRole.MINI_ADMIN
      ) {
        await reserveRoleSlot(input.role, session);
      }

    const user = new User({
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    passwordHash,
    employeeId: input.employeeId,
    departmentId,
    designation: input.designation,
    weeklyCapacityHours: input.weeklyCapacityHours,

    role: input.role,

    managerScope:
      input.role === UserRole.RESOURCE_MANAGER
        ? input.managerScope
        : undefined,

    accountStatus: AccountStatus.PENDING,
    employmentStatus: EmploymentStatus.ACTIVE,
    availabilityStatus: AvailabilityStatus.FREE,
  });

// Save within the same MongoDB transaction.
await user.save({ session });

await createActivityLog(
  {
    actorId: new mongoose.Types.ObjectId(creatorId),
    action: ActivityAction.ADMIN_ACCOUNT_CREATED,
    resourceType: 'USER',
    resourceId: user._id,
    targetUserId: user._id,
    description: `Created a ${user.role} account.`,
    metadata: {
      role: user.role,
      departmentId: user.departmentId?.toString() ?? null,
    },
  },
  session,
);

return user;

    });

    if (!createdUser) {
      throw new Error('User creation transaction was not completed');
    }

    // Never return the password hash.
    const {
      passwordHash: _passwordHash,
      ...safeUser
    } = createdUser.toObject();

    return safeUser;

  } catch (error: unknown) {
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      throw new Error(
        'Email or employee ID is already registered',
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
};
