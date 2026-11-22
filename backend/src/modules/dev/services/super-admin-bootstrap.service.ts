
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User, {
  UserRole,
  AccountStatus,
  EmploymentStatus,
  AvailabilityStatus,
} from '../../users/models/user.model.js';

import type { CreateUserInput } from '../../users/validators/user.validator.js';

const SALT_ROUNDS = 12;

export const createInitialSuperAdmin = async (
  input: CreateUserInput,
) => {
  const existingSuperAdmin = await User.exists({
    role: UserRole.SUPER_ADMIN,
  });

  if (existingSuperAdmin) {
    throw new Error('A Super Admin account already exists.');
  }

  const existingUser = await User.findOne({
    $or: [
      { email: input.email },
      { employeeId: input.employeeId },
    ],
  });

  if (existingUser) {
    if (existingUser.email === input.email) {
      throw new Error('A user with this email already exists.');
    }

    if (existingUser.employeeId === input.employeeId) {
      throw new Error('This employee ID is already registered.');
    }
  }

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
      departmentId: null,
      designation: input.designation,
      weeklyCapacityHours: input.weeklyCapacityHours,
      role: UserRole.SUPER_ADMIN,
      accountStatus: AccountStatus.ACTIVE,
      employmentStatus: EmploymentStatus.ACTIVE,
      availabilityStatus: AvailabilityStatus.FREE,
    });

    const { passwordHash: _passwordHash, ...safeUser } =
      user.toObject();

    return safeUser;
  } catch (error: unknown) {
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      if (error.message.includes('unique_super_admin_role')) {
        throw new Error('A Super Admin account already exists.');
      }

      throw new Error(
        'Email or employee ID is already registered.',
      );
    }

    throw error;
  }
};

