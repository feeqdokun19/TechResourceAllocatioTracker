
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  AvailabilityStatus,
  EmploymentStatus,
  UserRole,
} from '../../users/models/user.model.js';

import Project, {
  ProjectStatus,
} from '../../projects/models/project.model.js';

import Department, {
  DepartmentStatus,
} from '../../departments/models/department.model.js';

import ResourceAllocation, {
  ResourceAllocationStatus,
} from '../models/resource-allocation.model.js';

import {
  authorizeResourceAllocation,
} from '../policies/resource-allocation.policy.js';

import {
  assertResourceCapacityAvailable,
  getResourceCapacitySummary,
} from './resource-capacity.service.js';

import {
  ActivityAction,
} from '../../audit/models/activity-log.model.js';

import {
  createActivityLog,
} from '../../audit/services/activity-log.service.js';

interface CreateResourceAllocationInput {
  userId: string;
  projectId: string;
  allocatedHours: number;
  startDate: Date;
  endDate: Date;
  actorId: string;
}

interface UpdateResourceAllocationInput {
  allocationId: string;
  actorId: string;
  allocatedHours?: number;
  startDate?: Date;
  endDate?: Date;
}

interface ReleaseResourceAllocationInput {
  allocationId: string;
  actorId: string;
  reason: string;
}

interface CompleteResourceAllocationInput {
  allocationId: string;
  actorId: string;
}

interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

const normalizeDate = (date: Date): Date => {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
    ),
  );
};

const normalizeEndDate = (date: Date): Date => {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );
};

const validateInput = (
  input: CreateResourceAllocationInput,
): void => {
  if (
    !mongoose.isValidObjectId(input.userId) ||
    !mongoose.isValidObjectId(input.projectId) ||
    !mongoose.isValidObjectId(input.actorId)
  ) {
    throw new Error('One or more supplied IDs are invalid.');
  }

  if (
    !Number.isFinite(input.allocatedHours) ||
    input.allocatedHours <= 0 ||
    input.allocatedHours > 168
  ) {
    throw new Error('Allocated hours must be between 0 and 168.');
  }

  if (
    !(input.startDate instanceof Date) ||
    Number.isNaN(input.startDate.getTime()) ||
    !(input.endDate instanceof Date) ||
    Number.isNaN(input.endDate.getTime()) ||
    input.startDate > input.endDate
  ) {
    throw new Error('A valid allocation date range is required.');
  }
};

const validateUpdateInput = (
  input: UpdateResourceAllocationInput,
): void => {
  if (
    !mongoose.isValidObjectId(input.allocationId) ||
    !mongoose.isValidObjectId(input.actorId)
  ) {
    throw new Error('One or more supplied IDs are invalid.');
  }

  if (
    input.allocatedHours === undefined &&
    input.startDate === undefined &&
    input.endDate === undefined
  ) {
    throw new Error(
      'At least one allocation field must be provided for adjustment.',
    );
  }

  if (
    input.allocatedHours !== undefined &&
    (
      !Number.isFinite(input.allocatedHours) ||
      input.allocatedHours <= 0 ||
      input.allocatedHours > 168
    )
  ) {
    throw new Error('Allocated hours must be between 0 and 168.');
  }

  for (const date of [input.startDate, input.endDate]) {
    if (
      date !== undefined &&
      (!(date instanceof Date) || Number.isNaN(date.getTime()))
    ) {
      throw new Error('A valid allocation date range is required.');
    }
  }
};

const validateReleaseInput = (
  input: ReleaseResourceAllocationInput,
): void => {
  if (
    !mongoose.isValidObjectId(input.allocationId) ||
    !mongoose.isValidObjectId(input.actorId)
  ) {
    throw new Error('One or more supplied IDs are invalid.');
  }

  if (
    typeof input.reason !== 'string' ||
    input.reason.trim().length === 0 ||
    input.reason.trim().length > 500
  ) {
    throw new Error(
      'A release reason is required and must not exceed 500 characters.',
    );
  }
};

export const createResourceAllocation = async (
  input: CreateResourceAllocationInput,
  requestContext?: RequestContext,
) => {
  validateInput(input);

  input.startDate = normalizeDate(input.startDate);
input.endDate = normalizeEndDate(input.endDate);

  const session = await mongoose.startSession();

  try {
    let createdAllocation = null;

    await session.withTransaction(async () => {
      const actor = await User.findById(input.actorId)
        .select('role accountStatus employmentStatus departmentId managerScope')
        .session(session);

      if (!actor) {
        throw new Error('Allocation manager not found.');
      }

      if (
        actor.accountStatus !== AccountStatus.ACTIVE ||
        actor.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Allocation manager must have an active account and active employment.',
        );
      }

      const project = await Project.findById(input.projectId)
        .session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      if (
        project.status !== ProjectStatus.PLANNING &&
        project.status !== ProjectStatus.ACTIVE
      ) {
        throw new Error(
          'Resources can only be allocated to PLANNING or ACTIVE projects.',
        );
      }

    if (
    input.startDate < normalizeDate(project.startDate) ||
    input.endDate > normalizeEndDate(project.targetEndDate)
  ) {
        throw new Error(
          'Allocation dates must fall within the project date range.',
        );
      }

      const department = await Department.findById(project.departmentId)
        .session(session);

      if (
        !department ||
        department.status !== DepartmentStatus.ACTIVE
      ) {
        throw new Error(
          'Project department must be active.',
        );
      }

      const employee = await User.findById(input.userId)
        .select('+allocationRevision role accountStatus employmentStatus departmentId weeklyCapacityHours')
        .session(session);

      if (!employee) {
        throw new Error('Employee not found.');
      }

      if (
        employee.role !== UserRole.DEVELOPER ||
        employee.accountStatus !== AccountStatus.ACTIVE ||
        employee.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Resource allocation is only available to active DEVELOPER employees.',
        );
      }

      if (!employee.departmentId) {
        throw new Error(
          'Employee must belong to an active department.',
        );
      }

      const employeeDepartment = await Department.findById(
        employee.departmentId,
      ).session(session);

      if (
        !employeeDepartment ||
        employeeDepartment.status !== DepartmentStatus.ACTIVE
      ) {
        throw new Error(
          'Employee department must be active.',
        );
      }

      authorizeResourceAllocation(
        {
          id: actor._id.toString(),
          role: actor.role,
          departmentId: actor.departmentId ?? null,
          managerScope: actor.managerScope,
        },
        {
          departmentId: project.departmentId,
        },
      );

      authorizeResourceAllocation(
        {
          id: actor._id.toString(),
          role: actor.role,
          departmentId: actor.departmentId ?? null,
          managerScope: actor.managerScope,
        },
        {
          departmentId: employee.departmentId,
        },
      );

      const isProjectMember = project.projectMembers.some(
        (member) =>
          member.userId.toString() === employee._id.toString(),
      );

      if (!isProjectMember) {
        throw new Error(
          'Employee must be an existing member of the project before allocation.',
        );
      }

      // Write to the employee document inside the transaction.
      // This creates a write conflict when another allocation
      // transaction tries to modify the same employee.
      const revisionUpdate = await User.updateOne(
        { _id: employee._id },
        { $inc: { allocationRevision: 1 } },
        { session },
      );

      if (revisionUpdate.modifiedCount !== 1) {
        throw new Error(
          'Unable to secure employee allocation record.',
        );
      }

      await assertResourceCapacityAvailable(
        employee._id.toString(),
        input.startDate,
        input.endDate,
        input.allocatedHours,
        session,
      );

      const [allocation] = await ResourceAllocation.create(
        [
          {
            userId: employee._id,
            projectId: project._id,
            allocatedHours: input.allocatedHours,
            startDate: input.startDate,
            endDate: input.endDate,
            status: ResourceAllocationStatus.ACTIVE,
            createdBy: actor._id,
            releasedBy: null,
            releasedAt: null,
            releaseReason: null,
            completedBy: null,
            completedAt: null,
          },
        ],
        { session },
      );

      if (!allocation) {
        throw new Error(
          'Resource allocation creation failed.',
        );
      }

      await synchronizeResourceAvailability(
        employee._id.toString(),
        session,
      );

      await createActivityLog(
        {
          actorId: actor._id,
          action: ActivityAction.RESOURCE_ALLOCATION_CREATED,
          resourceType: 'RESOURCE_ALLOCATION',
          resourceId: allocation._id,
          targetUserId: employee._id,
          description:
            `Allocated ${input.allocatedHours} weekly hours to employee ` +
            `${employee._id} for project ${project._id}.`,
          metadata: {
            projectId: project._id.toString(),
            allocatedHours: input.allocatedHours,
            startDate: input.startDate.toISOString(),
            endDate: input.endDate.toISOString(),
          },
          ipAddress: requestContext?.ipAddress,
          userAgent: requestContext?.userAgent,
        },
        session,
      );

      createdAllocation = allocation;
    });

    if (!createdAllocation) {
      throw new Error('Resource allocation creation failed.');
    }

    return createdAllocation;
  } finally {
    await session.endSession();
  }
};

export const updateResourceAllocation = async (
  input: UpdateResourceAllocationInput,
  requestContext?: RequestContext,
) => {
  validateUpdateInput(input);

  const session = await mongoose.startSession();

  try {
    let updatedAllocation = null;

    await session.withTransaction(async () => {
      const actor = await User.findById(input.actorId)
        .select('role accountStatus employmentStatus departmentId managerScope')
        .session(session);

      if (!actor) {
        throw new Error('Allocation manager not found.');
      }

      if (
        actor.accountStatus !== AccountStatus.ACTIVE ||
        actor.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Allocation manager must have an active account and active employment.',
        );
      }

      const allocation = await ResourceAllocation.findById(
        input.allocationId,
      ).session(session);

      if (!allocation) {
        throw new Error('Resource allocation not found.');
      }

      if (allocation.status !== ResourceAllocationStatus.ACTIVE) {
        throw new Error('Only ACTIVE resource allocations can be adjusted.');
      }

      const project = await Project.findById(
        allocation.projectId,
      ).session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      if (
        project.status !== ProjectStatus.PLANNING &&
        project.status !== ProjectStatus.ACTIVE
      ) {
        throw new Error(
          'Resources can only be allocated to PLANNING or ACTIVE projects.',
        );
      }

      const employee = await User.findById(allocation.userId)
        .select('+allocationRevision role accountStatus employmentStatus departmentId weeklyCapacityHours')
        .session(session);

      if (!employee) {
        throw new Error('Employee not found.');
      }

      if (
        employee.role !== UserRole.DEVELOPER ||
        employee.accountStatus !== AccountStatus.ACTIVE ||
        employee.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Resource allocation is only available to active DEVELOPER employees.',
        );
      }

      if (!employee.departmentId) {
        throw new Error('Employee must belong to an active department.');
      }

      const projectDepartment = await Department.findById(
        project.departmentId,
      ).session(session);

      if (
        !projectDepartment ||
        projectDepartment.status !== DepartmentStatus.ACTIVE
      ) {
        throw new Error('Project department must be active.');
      }

      const employeeDepartment = await Department.findById(
        employee.departmentId,
      ).session(session);

      if (
        !employeeDepartment ||
        employeeDepartment.status !== DepartmentStatus.ACTIVE
      ) {
        throw new Error('Employee department must be active.');
      }

      const actorContext = {
        id: actor._id.toString(),
        role: actor.role,
        departmentId: actor.departmentId ?? null,
        managerScope: actor.managerScope,
      };

      authorizeResourceAllocation(
        actorContext,
        { departmentId: project.departmentId },
      );

      authorizeResourceAllocation(
        actorContext,
        { departmentId: employee.departmentId },
      );

      const isProjectMember = project.projectMembers.some(
        (member) =>
          member.userId.toString() === employee._id.toString(),
      );

      if (!isProjectMember) {
        throw new Error(
          'Employee must remain a member of the project before allocation adjustment.',
        );
      }

      const normalizedStartDate = normalizeDate(
        input.startDate ?? allocation.startDate,
      );

      const normalizedEndDate = normalizeEndDate(
        input.endDate ?? allocation.endDate,
      );

      if (normalizedStartDate > normalizedEndDate) {
        throw new Error('A valid allocation date range is required.');
      }

      if (
        normalizedStartDate < normalizeDate(project.startDate) ||
        normalizedEndDate > normalizeEndDate(project.targetEndDate)
      ) {
        throw new Error(
          'Allocation dates must fall within the project date range.',
        );
      }

      const allocatedHours =
        input.allocatedHours ?? allocation.allocatedHours;

      // Serialize allocation changes for this employee.
      const revisionUpdate = await User.updateOne(
        { _id: employee._id },
        { $inc: { allocationRevision: 1 } },
        { session },
      );

      if (revisionUpdate.modifiedCount !== 1) {
        throw new Error(
          'Unable to secure employee allocation record.',
        );
      }

      await assertResourceCapacityAvailable(
        employee._id.toString(),
        normalizedStartDate,
        normalizedEndDate,
        allocatedHours,
        session,
        allocation._id.toString(),
      );

      const previousValues = {
        allocatedHours: allocation.allocatedHours,
        startDate: allocation.startDate.toISOString(),
        endDate: allocation.endDate.toISOString(),
      };

      allocation.allocatedHours = allocatedHours;
      allocation.startDate = normalizedStartDate;
      allocation.endDate = normalizedEndDate;

      await allocation.save({ session });

      await synchronizeResourceAvailability(
        employee._id.toString(),
        session,
      );

      await createActivityLog(
        {
          actorId: actor._id,
          action: ActivityAction.RESOURCE_ALLOCATION_UPDATED,
          resourceType: 'RESOURCE_ALLOCATION',
          resourceId: allocation._id,
          targetUserId: employee._id,
          description:
            `Adjusted resource allocation ${allocation._id} for employee ` +
            `${employee._id} on project ${project._id}.`,
          metadata: {
            projectId: project._id.toString(),
            previous: previousValues,
            updated: {
              allocatedHours,
              startDate: normalizedStartDate.toISOString(),
              endDate: normalizedEndDate.toISOString(),
            },
          },
          ipAddress: requestContext?.ipAddress,
          userAgent: requestContext?.userAgent,
        },
        session,
      );

      updatedAllocation = allocation;
    });

    if (!updatedAllocation) {
      throw new Error('Resource allocation adjustment failed.');
    }

    return updatedAllocation;
  } finally {
    await session.endSession();
  }
};

export const releaseResourceAllocation = async (
  input: ReleaseResourceAllocationInput,
  requestContext?: RequestContext,
) => {
  validateReleaseInput(input);

  const session = await mongoose.startSession();

  try {
    let releasedAllocation = null;

    await session.withTransaction(async () => {
      const actor = await User.findById(input.actorId)
        .select('role accountStatus employmentStatus departmentId managerScope')
        .session(session);

      if (!actor) {
        throw new Error('Allocation manager not found.');
      }

      if (
        actor.accountStatus !== AccountStatus.ACTIVE ||
        actor.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Allocation manager must have an active account and active employment.',
        );
      }

      const allocation = await ResourceAllocation.findById(
        input.allocationId,
      ).session(session);

      if (!allocation) {
        throw new Error('Resource allocation not found.');
      }

      if (allocation.status !== ResourceAllocationStatus.ACTIVE) {
        throw new Error('Only ACTIVE resource allocations can be released.');
      }

      const project = await Project.findById(
        allocation.projectId,
      ).session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      const employee = await User.findById(allocation.userId)
        .select('+allocationRevision departmentId')
        .session(session);

      if (!employee) {
        throw new Error('Employee not found.');
      }

      if (!employee.departmentId) {
        throw new Error('Employee must belong to a department.');
      }

      const actorContext = {
        id: actor._id.toString(),
        role: actor.role,
        departmentId: actor.departmentId ?? null,
        managerScope: actor.managerScope,
      };

      authorizeResourceAllocation(
        actorContext,
        { departmentId: project.departmentId },
      );

      authorizeResourceAllocation(
        actorContext,
        { departmentId: employee.departmentId },
      );

      // Serialize this release against concurrent allocation changes.
      const revisionUpdate = await User.updateOne(
        { _id: employee._id },
        { $inc: { allocationRevision: 1 } },
        { session },
      );

      if (revisionUpdate.modifiedCount !== 1) {
        throw new Error(
          'Unable to secure employee allocation record.',
        );
      }

      allocation.status = ResourceAllocationStatus.RELEASED;
      allocation.releasedBy = actor._id;
      allocation.releasedAt = new Date();
      allocation.releaseReason = input.reason.trim();

      await allocation.save({ session });

      await synchronizeResourceAvailability(
        employee._id.toString(),
        session,
      );

      await createActivityLog(
        {
          actorId: actor._id,
          action: ActivityAction.RESOURCE_ALLOCATION_RELEASED,
          resourceType: 'RESOURCE_ALLOCATION',
          resourceId: allocation._id,
          targetUserId: employee._id,
          description:
            `Released resource allocation ${allocation._id} for employee ` +
            `${employee._id} on project ${project._id}.`,
          metadata: {
            projectId: project._id.toString(),
            allocatedHours: allocation.allocatedHours,
            startDate: allocation.startDate.toISOString(),
            endDate: allocation.endDate.toISOString(),
            releaseReason: input.reason.trim(),
          },
          ipAddress: requestContext?.ipAddress,
          userAgent: requestContext?.userAgent,
        },
        session,
      );

      releasedAllocation = allocation;
    });

    if (!releasedAllocation) {
      throw new Error('Resource allocation release failed.');
    }

    return releasedAllocation;
  } finally {
    await session.endSession();
  }
};

export const completeResourceAllocation = async (
  input: CompleteResourceAllocationInput,
  requestContext?: RequestContext,
) => {
  if (
    !mongoose.isValidObjectId(input.allocationId) ||
    !mongoose.isValidObjectId(input.actorId)
  ) {
    throw new Error('One or more supplied IDs are invalid.');
  }

  const session = await mongoose.startSession();

  try {
    let completedAllocation = null;

    await session.withTransaction(async () => {
      const actor = await User.findById(input.actorId)
        .select('role accountStatus employmentStatus departmentId managerScope')
        .session(session);

      if (!actor) {
        throw new Error('Allocation manager not found.');
      }

      if (
        actor.accountStatus !== AccountStatus.ACTIVE ||
        actor.employmentStatus !== EmploymentStatus.ACTIVE
      ) {
        throw new Error(
          'Allocation manager must have an active account and active employment.',
        );
      }

      const allocation = await ResourceAllocation.findById(
        input.allocationId,
      ).session(session);

      if (!allocation) {
        throw new Error('Resource allocation not found.');
      }

      if (allocation.status !== ResourceAllocationStatus.ACTIVE) {
        throw new Error(
          'Only ACTIVE resource allocations can be completed.',
        );
      }

      const project = await Project.findById(
        allocation.projectId,
      ).session(session);

      if (!project) {
        throw new Error('Project not found.');
      }

      const employee = await User.findById(allocation.userId)
        .select('+allocationRevision departmentId')
        .session(session);

      if (!employee) {
        throw new Error('Employee not found.');
      }

      if (!employee.departmentId) {
        throw new Error('Employee must belong to a department.');
      }

      const actorContext = {
        id: actor._id.toString(),
        role: actor.role,
        departmentId: actor.departmentId ?? null,
        managerScope: actor.managerScope,
      };

      authorizeResourceAllocation(
        actorContext,
        { departmentId: project.departmentId },
      );

      authorizeResourceAllocation(
        actorContext,
        { departmentId: employee.departmentId },
      );

      // Serialize completion against concurrent allocation changes.
      const revisionUpdate = await User.updateOne(
        { _id: employee._id },
        { $inc: { allocationRevision: 1 } },
        { session },
      );

      if (revisionUpdate.modifiedCount !== 1) {
        throw new Error(
          'Unable to secure employee allocation record.',
        );
      }

      allocation.status = ResourceAllocationStatus.COMPLETED;
      allocation.completedBy = actor._id;
      allocation.completedAt = new Date();

      await allocation.save({ session });

      await synchronizeResourceAvailability(
        employee._id.toString(),
        session,
      );

      await createActivityLog(
        {
          actorId: actor._id,
          action: ActivityAction.RESOURCE_ALLOCATION_COMPLETED,
          resourceType: 'RESOURCE_ALLOCATION',
          resourceId: allocation._id,
          targetUserId: employee._id,
          description:
            `Completed resource allocation ${allocation._id} for employee ` +
            `${employee._id} on project ${project._id}.`,
          metadata: {
            projectId: project._id.toString(),
            allocatedHours: allocation.allocatedHours,
            startDate: allocation.startDate.toISOString(),
            endDate: allocation.endDate.toISOString(),
          },
          ipAddress: requestContext?.ipAddress,
          userAgent: requestContext?.userAgent,
        },
        session,
      );

      completedAllocation = allocation;
    });

    if (!completedAllocation) {
      throw new Error('Resource allocation completion failed.');
    }

    return completedAllocation;
  } finally {
    await session.endSession();
  }
};

const synchronizeResourceAvailability = async (
  userId: string,
  session: mongoose.ClientSession,
): Promise<void> => {
  const user = await User.findById(userId)
    .select('availabilityStatus')
    .session(session);

  if (!user) {
    throw new Error('Employee not found.');
  }

  // Preserve manually assigned out-of-office status.
  if (user.availabilityStatus === AvailabilityStatus.OOO) {
    return;
  }

  const today = new Date();

  const startOfToday = new Date(
    Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate(),
    ),
  );

  const endOfToday = new Date(
    Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );

  const capacity = await getResourceCapacitySummary(
    userId,
    startOfToday,
    endOfToday,
    session,
  );

  let availabilityStatus: AvailabilityStatus;

  if (capacity.maximumAllocatedHours === 0) {
    availabilityStatus = AvailabilityStatus.FREE;
  } else if (capacity.isOverallocated) {
    availabilityStatus = AvailabilityStatus.OVERALLOCATED;
  } else if (
    capacity.maximumAllocatedHours >= capacity.weeklyCapacityHours
  ) {
    availabilityStatus = AvailabilityStatus.FULLY_ALLOCATED;
  } else {
    availabilityStatus = AvailabilityStatus.PARTIALLY_ALLOCATED;
  }

  user.availabilityStatus = availabilityStatus;

  await user.save({ session });
};