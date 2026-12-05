
import mongoose from 'mongoose';

import Department, {
  DepartmentStatus,
} from '../models/department.model.js';

import { ActivityAction } from '../../audit/models/activity-log.model.js';
import { createActivityLog } from '../../audit/services/activity-log.service.js';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../users/models/user.model.js';

import type {
  CreateDepartmentInput,
  UpdateDepartmentInput,
} from '../validators/department.validator.js';


export const createDepartment = async (
  input: CreateDepartmentInput,
  actorId: string,
) => {
  const session = await mongoose.startSession();

  try {
    let createdDepartment = null;

    await session.withTransaction(async () => {
      const [department] = await Department.create(
        [
          {
            name: input.name,
            code: input.code,
            description: input.description ?? '',
            status: DepartmentStatus.ACTIVE,
            headOfDepartmentId: null,
          },
        ],
        { session },
      );

      if (!department) {
        throw new Error('Department creation failed.');
      }

      await createActivityLog(
        {
          actorId: new mongoose.Types.ObjectId(actorId),
          action: ActivityAction.DEPARTMENT_CREATED,
          resourceType: 'DEPARTMENT',
          resourceId: department._id,
          description: `Created department "${department.name}".`,
          metadata: {
            departmentCode: department.code,
          },
        },
        session,
      );

      createdDepartment = department;
    });

    if (!createdDepartment) {
      throw new Error('Department creation failed.');
    }

    return createdDepartment;
  } catch (error: unknown) {
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      throw new Error('A department with this code already exists.');
    }

    throw error;
  } finally {
    await session.endSession();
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


export const appointDepartmentHead = async (
  departmentId: string,
  userId: string,
  actorId: string,
) => {
  if (
    !mongoose.isValidObjectId(departmentId) ||
    !mongoose.isValidObjectId(userId)
  ) {
    throw new Error('Invalid department or user ID.');
  }

  const departmentObjectId = new mongoose.Types.ObjectId(departmentId);
  const userObjectId = new mongoose.Types.ObjectId(userId);

  const session = await mongoose.startSession();

  try {
    let updatedDepartment = null;

    await session.withTransaction(async () => {
      const department = await Department.findOne({
        _id: departmentObjectId,
        status: DepartmentStatus.ACTIVE,
      }).session(session);

      if (!department) {
        throw new Error('Department not found or is inactive.');
      }

      if (department.headOfDepartmentId) {
        throw new Error(
          'This department already has a Head of Department.',
        );
      }

      const user = await User.findOne({
        _id: userObjectId,
        role: {
          $in: [UserRole.ADMIN, UserRole.RESOURCE_MANAGER],
        },
        accountStatus: AccountStatus.ACTIVE,
        employmentStatus: EmploymentStatus.ACTIVE,
        departmentId: departmentObjectId,
      })
        .select('role departmentId accountStatus employmentStatus')
        .session(session);

      if (!user) {
        throw new Error(
          'HOD must be an active ADMIN or RESOURCE_MANAGER belonging to this department.',
        );
      }

      const existingHead = await Department.findOne({
        headOfDepartmentId: userObjectId,
      }).session(session);

      if (existingHead) {
        throw new Error(
          'This user is already the Head of another department.',
        );
      }

      department.headOfDepartmentId = userObjectId;

      await department.save({ session });

      await createActivityLog(
        {
          actorId: new mongoose.Types.ObjectId(actorId),
          action: ActivityAction.DEPARTMENT_HEAD_APPOINTED,
          resourceType: 'DEPARTMENT',
          resourceId: department._id,
          targetUserId: userObjectId,
          description: `Appointed a Head of Department for "${department.name}".`,
          metadata: {
            headOfDepartmentId: userObjectId.toString(),
          },
        },
        session,
      );

      updatedDepartment = department;
    });

    if (!updatedDepartment) {
      throw new Error('HOD appointment failed.');
    }

    return updatedDepartment;
  } catch (error: unknown) {
    if (
      error instanceof mongoose.mongo.MongoServerError &&
      error.code === 11000
    ) {
      throw new Error(
        'This user is already the Head of another department.',
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
};


export const removeDepartmentHead = async (
  departmentId: string,
  actorId: string,
) => {
  if (!mongoose.isValidObjectId(departmentId)) {
    throw new Error('Invalid department ID.');
  }

  const departmentObjectId = new mongoose.Types.ObjectId(departmentId);

  const session = await mongoose.startSession();

  try {
    let updatedDepartment = null;

    await session.withTransaction(async () => {
      const department = await Department.findById(
        departmentObjectId,
      ).session(session);

      if (!department) {
        throw new Error('Department not found.');
      }

      if (!department.headOfDepartmentId) {
        throw new Error(
          'This department does not currently have a Head of Department.',
        );
      }

      const formerHeadId = department.headOfDepartmentId;

      department.headOfDepartmentId = null;

      await department.save({ session });

      await createActivityLog(
        {
          actorId: new mongoose.Types.ObjectId(actorId),
          action: ActivityAction.DEPARTMENT_HEAD_REMOVED,
          resourceType: 'DEPARTMENT',
          resourceId: department._id,
          targetUserId: formerHeadId,
          description: `Removed the Head of Department from "${department.name}".`,
          metadata: {
            formerHeadId: formerHeadId.toString(),
          },
        },
        session,
      );

      updatedDepartment = department;
    });

    if (!updatedDepartment) {
      throw new Error('HOD removal failed.');
    }

    return updatedDepartment;
  } finally {
    await session.endSession();
  }
};

export const updateDepartment = async (
  departmentId: string,
  input: UpdateDepartmentInput,
  actorId: string,
) => {
  if (!mongoose.isValidObjectId(departmentId)) {
    throw new Error('Invalid department ID.');
  }

  const session = await mongoose.startSession();

  try {
    let updatedDepartment = null;

    await session.withTransaction(async () => {
      const department = await Department.findById(
        departmentId,
      ).session(session);

      if (!department) {
        throw new Error('Department not found.');
      }

      const changes = Object.keys(input);

      for (const [key, value] of Object.entries(input)) {
        if (value !== undefined) {
          department.set(key, value);
        }
      }

      await department.save({ session });

      await createActivityLog(
        {
          actorId: new mongoose.Types.ObjectId(actorId),
          action: ActivityAction.DEPARTMENT_UPDATED,
          resourceType: 'DEPARTMENT',
          resourceId: department._id,
          description: `Updated department "${department.name}".`,
          metadata: {
            changedFields: changes,
          },
        },
        session,
      );

      updatedDepartment = department;
    });

    if (!updatedDepartment) {
      throw new Error('Department update failed.');
    }

    return updatedDepartment;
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
  } finally {
    await session.endSession();
  }
};
