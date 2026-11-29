import mongoose from 'mongoose';

import ActivityLog, {
  ActivityAction,
} from '../models/activity-log.model.js';

export interface CreateActivityLogInput {
  actorId: mongoose.Types.ObjectId;
  action: ActivityAction;
  resourceType: string;
  resourceId: mongoose.Types.ObjectId;
  targetUserId?: mongoose.Types.ObjectId | null;
  description: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export const createActivityLog = async (
  input: CreateActivityLogInput,
  session?: mongoose.ClientSession,
) => {
  const [activityLog] = await ActivityLog.create(
    [input],
    session ? { session } : {},
  );

  return activityLog;
};
