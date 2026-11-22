
import type { Request, Response } from 'express';

import {
  createDepartmentSchema,
  updateDepartmentSchema,
} from '../validators/department.validator.js';

import {
  createDepartment,
  getDepartments,
  updateDepartment,
} from '../services/department.service.js';

export const createDepartmentController = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const validationResult = createDepartmentSchema.safeParse(req.body);

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Department validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  try {
    const department = await createDepartment(validationResult.data);

    res.status(201).json({
      success: true,
      message: 'Department created successfully.',
      data: {
        department,
      },
    });
  } catch (error: unknown) {
    if (
      error instanceof Error &&
      error.message === 'A department with this code already exists.'
    ) {
      res.status(409).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error('Department creation failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while creating the department.',
    });
  }
};


export const getDepartmentsController = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const departments = await getDepartments();

    res.status(200).json({
      success: true,
      message: 'Departments retrieved successfully.',
      data: {
        count: departments.length,
        departments,
      },
    });
  } catch (error: unknown) {
    console.error('Department retrieval failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while retrieving departments.',
    });
  }
};

export const updateDepartmentController = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const validationResult = updateDepartmentSchema.safeParse(req.body);

  if (!validationResult.success) {
    res.status(400).json({
      success: false,
      message: 'Department validation failed.',
      errors: validationResult.error.issues,
    });
    return;
  }

  const { departmentId } = req.params;

  if (typeof departmentId !== 'string') {
    res.status(400).json({
      success: false,
      message: 'Invalid department ID.',
    });
    return;
  }

  try {
    const department = await updateDepartment(
      departmentId,
      validationResult.data,
    );

    res.status(200).json({
      success: true,
      message: 'Department updated successfully.',
      data: {
        department,
      },
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message === 'Invalid department ID.') {
        res.status(400).json({
          success: false,
          message: error.message,
        });
        return;
      }

      if (error.message === 'Department not found.') {
        res.status(404).json({
          success: false,
          message: error.message,
        });
        return;
      }

      if (
        error.message ===
        'A department with this code already exists.'
      ) {
        res.status(409).json({
          success: false,
          message: error.message,
        });
        return;
      }
    }

    console.error('Department update failed:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while updating the department.',
    });
  }
};

