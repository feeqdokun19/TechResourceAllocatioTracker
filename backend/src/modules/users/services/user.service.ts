
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User, {
  UserRole,
  AccountStatus,
  EmploymentStatus,
  AvailabilityStatus,
} from '../models/user.model.js';

import type { CreateUserInput } from '../validators/user.validator.js';

const SALT_ROUNDS = 12;

/**
 * Creates a new user account.
 *
 * Security rules:
 * - Passwords are hashed before storage.
 * - Email addresses and employee IDs must be unique.
 * - New users receive the DEVELOPER role.
 * - New accounts start with PENDING status.
 * - Privileged roles cannot be assigned through this operation.
 */
export const createUser = async (input: CreateUserInput) => {
  // Validate department ID format when provided.
  if (
    input.departmentId &&
    !mongoose.Types.ObjectId.isValid(input.departmentId)
  ) {
    throw new Error('Invalid department ID');
  }

  // Check for existing email or employee ID.
  const existingUser = await User.findOne({
    $or: [
      { email: input.email },
      { employeeId: input.employeeId },
    ],
  });

  if (existingUser) {
    if (existingUser.email === input.email) {
      throw new Error('A user with this email already exists');
    }

    if (existingUser.employeeId === input.employeeId) {
      throw new Error('This employee ID is already registered');
    }
  }

  // Hash the password before saving.
  const passwordHash = await bcrypt.hash(
    input.password,
    SALT_ROUNDS,
  );

  try {
    const user = await User.create({
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      passwordHash,
      employeeId: input.employeeId,

      departmentId: input.departmentId
        ? new mongoose.Types.ObjectId(input.departmentId)
        : null,

      designation: input.designation,
      weeklyCapacityHours: input.weeklyCapacityHours,

      // Privileged roles are deliberately excluded.
      role: UserRole.DEVELOPER,

      // New accounts require activation.
      accountStatus: AccountStatus.PENDING,
      employmentStatus: EmploymentStatus.ACTIVE,
      availabilityStatus: AvailabilityStatus.FREE,
    });

    // Never return the password hash to the caller.
    const { passwordHash: _passwordHash, ...safeUser } = user.toObject();

    return safeUser;

 
  } catch (error: unknown) {
    // Handle duplicate-key errors, including concurrent requests.
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      throw new Error(
        'Email or employee ID is already registered',
      );
    }

    throw error;
  }
};
