import mongoose from "mongoose";

import RoleLimit from "../models/role-limit.model.js";
import User, { UserRole } from "../models/user.model.js";

const ROLE_LIMITS = {
  ADMIN: 4,
  MINI_ADMIN: 3,
} as const;

type LimitedRole = keyof typeof ROLE_LIMITS;

/**
 * Initialise role-limit records.
 * Existing counters are preserved.
 */
export const initialiseRoleLimits = async (): Promise<void> => {
  const roles = Object.keys(ROLE_LIMITS) as LimitedRole[];

  for (const role of roles) {
    const limit = ROLE_LIMITS[role];

    const currentCount = await User.countDocuments({
      role: role as UserRole,
    });

    await RoleLimit.updateOne(
      { role },
      {
        $setOnInsert: {
          role,
          limit,
          currentCount,
        },
      },
      { upsert: true },
    );
  }
};

/**
 * Atomically reserve a role slot within a MongoDB transaction.
 */
export const reserveRoleSlot = async (
  role: LimitedRole,
  session: mongoose.ClientSession,
): Promise<void> => {
  const reserved = await RoleLimit.findOneAndUpdate(
    {
      role,
      $expr: {
        $lt: ["$currentCount", "$limit"],
      },
    },
    {
      $inc: { currentCount: 1 },
    },
    {
      returnDocument: "after",
      session,
    },
  );

  if (!reserved) {
    throw new Error(`The maximum number of ${role} accounts has been reached.`);
  }
};

/**
 * Release a role slot within a MongoDB transaction.
 */
export const releaseRoleSlot = async (
  role: LimitedRole,
  session: mongoose.ClientSession,
): Promise<void> => {
  await RoleLimit.updateOne(
    {
      role,
      currentCount: { $gt: 0 },
    },
    {
      $inc: { currentCount: -1 },
    },
    { session },
  );
};
