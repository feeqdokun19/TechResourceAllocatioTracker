
import mongoose from 'mongoose';

import ActivityLog, {
  ActivityAction,
} from '../models/activity-log.model.js';

import { UserRole } from '../../users/models/user.model.js';
import type { ListAuditLogsInput } from '../validators/audit.validator.js';

interface AuditRequester {
  id: string;
  role: UserRole;
}

interface AuditFilter {
  _id?: mongoose.Types.ObjectId;
  actorId?: mongoose.Types.ObjectId;
  action?: ActivityAction;
  resourceType?: string;
  resourceId?: mongoose.Types.ObjectId;
  targetUserId?: mongoose.Types.ObjectId;
  createdAt?: {
    $gte?: Date;
    $lte?: Date;
  };
}

const safeAuditFields =
  '_id actorId action resourceType resourceId targetUserId description createdAt';

const buildAccessFilter = (
  requester: AuditRequester,
): AuditFilter => {
  const filter: AuditFilter = {};

  if (requester.role === UserRole.ADMIN) {
    filter.actorId = new mongoose.Types.ObjectId(requester.id);
  }

  return filter;
};

export const listAuditLogs = async (
  input: ListAuditLogsInput,
  requester: AuditRequester,
) => {
  const filter = buildAccessFilter(requester);

  if (input.action) filter.action = input.action;
  if (input.resourceType) filter.resourceType = input.resourceType;

  if (input.resourceId) {
    filter.resourceId = new mongoose.Types.ObjectId(input.resourceId);
  }

  if (input.targetUserId) {
    filter.targetUserId = new mongoose.Types.ObjectId(input.targetUserId);
  }

  // Only SUPER_ADMIN may select another actor.
  if (requester.role === UserRole.SUPER_ADMIN && input.actorId) {
    filter.actorId = new mongoose.Types.ObjectId(input.actorId);
  }

  if (input.from || input.to) {
    filter.createdAt = {
      ...(input.from ? { $gte: new Date(input.from) } : {}),
      ...(input.to ? { $lte: new Date(input.to) } : {}),
    };
  }

  const skip = (input.page - 1) * input.limit;

  const [auditLogs, total] = await Promise.all([
    ActivityLog.find(filter)
      .select(safeAuditFields)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(input.limit)
      .lean(),

    ActivityLog.countDocuments(filter),
  ]);

  return {
    auditLogs,
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.ceil(total / input.limit),
    },
  };
};

export const getAuditLogById = async (
  auditId: string,
  requester: AuditRequester,
) => {
  const filter = buildAccessFilter(requester);

  filter._id = new mongoose.Types.ObjectId(auditId);

  return ActivityLog.findOne(filter)
    .select(safeAuditFields)
    .lean();
};
