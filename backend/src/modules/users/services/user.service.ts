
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

export const createUser = async (
  input: CreateUserInput,
  session?: mongoose.ClientSession,
) => {
  if (
    input.departmentId &&
    !mongoose.Types.ObjectId.isValid(input.departmentId)
  ) {
    throw new Error('Invalid department ID');
  }

  let existingUserQuery = User.findOne({
    $or: [
      { email: input.email },
      { employeeId: input.employeeId },
    ],
  });

  if (session) {
    existingUserQuery = existingUserQuery.session(session);
  }

  const existingUser = await existingUserQuery;

  if (existingUser) {
    if (existingUser.email === input.email) {
      throw new Error('A user with this email already exists');
    }

    if (existingUser.employeeId === input.employeeId) {
      throw new Error('This employee ID is already registered');
    }
  }

  const passwordHash = await bcrypt.hash(
    input.password,
    SALT_ROUNDS,
  );

  const user = new User({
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
    role: UserRole.DEVELOPER,
    accountStatus: AccountStatus.PENDING,
    employmentStatus: EmploymentStatus.ACTIVE,
    availabilityStatus: AvailabilityStatus.FREE,
  });

  try {
    if (session) {
      await user.save({ session });
    } else {
      await user.save();
    }

    const {
      passwordHash: _passwordHash,
      ...safeUser
    } = user.toObject();

    return safeUser;
  } catch (error) {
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
