
import mongoose from 'mongoose';

import User from '../../users/models/user.model.js';
import ResourceAllocation, {
  ResourceAllocationStatus,
} from '../models/resource-allocation.model.js';

interface CapacityEvent {
  timestamp: number;
  hoursChange: number;
}

export interface ResourceCapacitySummary {
  weeklyCapacityHours: number;
  maximumAllocatedHours: number;
  minimumAvailableHours: number;
  isOverallocated: boolean;
}

const calculateMaximumConcurrentAllocation = (
  allocations: Array<{
    allocatedHours: number;
    startDate: Date;
    endDate: Date;
  }>,
  requestedStart: Date,
  requestedEnd: Date,
): number => {
  const events: CapacityEvent[] = [];

  const rangeStart = requestedStart.getTime();
  const rangeEnd = requestedEnd.getTime() + 1;

  for (const allocation of allocations) {
    const allocationStart = Math.max(
      allocation.startDate.getTime(),
      rangeStart,
    );

    const allocationEnd = Math.min(
      allocation.endDate.getTime() + 1,
      rangeEnd,
    );

    if (allocationStart >= allocationEnd) {
      continue;
    }

    events.push({
      timestamp: allocationStart,
      hoursChange: allocation.allocatedHours,
    });

    events.push({
      timestamp: allocationEnd,
      hoursChange: -allocation.allocatedHours,
    });
  }

  // Process allocation endings before new starts at the same timestamp.
  events.sort((a, b) => {
    if (a.timestamp !== b.timestamp) {
      return a.timestamp - b.timestamp;
    }

    return a.hoursChange - b.hoursChange;
  });

  let currentAllocatedHours = 0;
  let maximumAllocatedHours = 0;

  for (const event of events) {
    currentAllocatedHours += event.hoursChange;

    maximumAllocatedHours = Math.max(
      maximumAllocatedHours,
      currentAllocatedHours,
    );
  }

  return maximumAllocatedHours;
};

export const getResourceCapacitySummary = async (
  userId: string,
  startDate: Date,
  endDate: Date,
  session?: mongoose.ClientSession,
  excludeAllocationId?: string,
): Promise<ResourceCapacitySummary> => {
  if (
    !mongoose.Types.ObjectId.isValid(userId) ||
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime()) ||
    (excludeAllocationId !== undefined &&
    !mongoose.isValidObjectId(excludeAllocationId)) ||
    startDate > endDate
  ) {
    throw new Error('A valid employee and allocation period are required.');
  }

  let userQuery = User.findById(userId)
    .select('weeklyCapacityHours');

  if (session) {
    userQuery = userQuery.session(session);
  }

  const user = await userQuery;

  if (!user) {
    throw new Error('Employee not found.');
  }

  const allocationFilter: Record<string, unknown> = {
    userId: new mongoose.Types.ObjectId(userId),
    status: ResourceAllocationStatus.ACTIVE,
    startDate: { $lte: endDate },
    endDate: { $gte: startDate },
  };

  if (excludeAllocationId) {
    allocationFilter._id = {
      $ne: new mongoose.Types.ObjectId(excludeAllocationId),
    };
  }

  let allocationQuery = ResourceAllocation.find(
    allocationFilter,
  ).select('allocatedHours startDate endDate');

  if (session) {
    allocationQuery = allocationQuery.session(session);
  }

  const allocations = await allocationQuery.lean();

  const maximumAllocatedHours =
    calculateMaximumConcurrentAllocation(
      allocations,
      startDate,
      endDate,
    );

  const weeklyCapacityHours = user.weeklyCapacityHours;

  if (
  !Number.isFinite(weeklyCapacityHours) ||
  weeklyCapacityHours < 0 ||
  weeklyCapacityHours > 168
) {
  throw new Error('Employee weekly capacity is invalid.');
}

  const minimumAvailableHours =
    weeklyCapacityHours - maximumAllocatedHours;

  return {
    weeklyCapacityHours,
    maximumAllocatedHours,
    minimumAvailableHours,
    isOverallocated: minimumAvailableHours < 0,
  };
};

export const assertResourceCapacityAvailable = async (
  userId: string,
  startDate: Date,
  endDate: Date,
  additionalHours: number,
  session?: mongoose.ClientSession,
  excludeAllocationId?: string,
): Promise<ResourceCapacitySummary> => {
  if (
    !Number.isFinite(additionalHours) ||
    additionalHours <= 0
  ) {
    throw new Error('Allocated hours must be greater than zero.');
  }

  const capacity = await getResourceCapacitySummary(
    userId,
    startDate,
    endDate,
    session,
    excludeAllocationId,
  );

  if (
    capacity.maximumAllocatedHours + additionalHours >
    capacity.weeklyCapacityHours
  ) {
    throw new Error(
      `Allocation exceeds employee capacity. ` +
      `Available: ${capacity.minimumAvailableHours} hours; ` +
      `requested: ${additionalHours} hours.`,
    );
  }

  return capacity;
};
