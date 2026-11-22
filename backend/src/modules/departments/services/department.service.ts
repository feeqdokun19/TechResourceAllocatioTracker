
import mongoose from 'mongoose';

import Department, {
  DepartmentStatus,
} from '../models/department.model.js';

import type {
  CreateDepartmentInput,
  UpdateDepartmentInput,
} from '../validators/department.validator.js';


export const createDepartment = async (input: CreateDepartmentInput) => {
  try {
    const department = await Department.create({
      name: input.name,
      code: input.code,
      description: input.description ?? '',
      status: DepartmentStatus.ACTIVE,
      headOfDepartmentId: null,
    });

    return department;
  } catch (error: unknown) {
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      throw new Error('A department with this code already exists.');
    }

    throw error;
  }
};

// Retrieve all active departments, sorted alphabetically.
export const getDepartments = async () => {
  return Department.find({
    status: DepartmentStatus.ACTIVE,
  })
    .select(
      'name code description status headOfDepartmentId createdAt updatedAt',
    )
    .sort({ name: 1 })
    .lean();
};


export const updateDepartment = async (
  departmentId: string,
  input: UpdateDepartmentInput,
) => {
  if (!mongoose.isValidObjectId(departmentId)) {
    throw new Error('Invalid department ID.');
  }

  try {
    const department = await Department.findByIdAndUpdate(
      departmentId,
      {
        $set: input,
      },
      {
        new: true,
        runValidators: true,
      },
    ).lean();

    if (!department) {
      throw new Error('Department not found.');
    }

    return department;
  } catch (error: unknown) {
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      throw new Error(
        'A department with this code already exists.',
      );
    }

    throw error;
  }
};

