import mongoose from 'mongoose';

import User from '../models/user.model.js';

import type {
  ResourceProfileActor,
} from '../policies/resource-profile.policy.js';

import {
  authorizeResourceProfile,
} from '../policies/resource-profile.policy.js';

import type {
  UpdateResourceProfileInput,
} from '../validators/resource-profile.validator.js';

import {
  ActivityAction,
} from '../../audit/models/activity-log.model.js';

import {
  createActivityLog,
} from '../../audit/services/activity-log.service.js';

const isProfileComplete = (profile: {
  professionalSummary?: string;
  yearsOfExperience?: number;
  highestQualification?: string;
}): boolean => {
  return (
    Boolean(profile.professionalSummary?.trim()) &&
    profile.yearsOfExperience !== undefined &&
    Boolean(profile.highestQualification?.trim())
  );
};

const toProfileResponse = (user: {
  _id: mongoose.Types.ObjectId;
  firstName: string;
  lastName: string;
  employeeId: string;
  designation: string;
  departmentId?: mongoose.Types.ObjectId | null;
  professionalProfile?: unknown;
}) => ({
  userId: user._id,
  firstName: user.firstName,
  lastName: user.lastName,
  employeeId: user.employeeId,
  designation: user.designation,
  departmentId: user.departmentId ?? null,
  professionalProfile: user.professionalProfile ?? null,
});

export const getResourceProfile = async (
  actor: ResourceProfileActor,
  targetUserId: string,
) => {
  if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
    throw new Error('Invalid user ID');
  }

  const target = await User.findById(targetUserId).select(
    '_id firstName lastName employeeId designation departmentId professionalProfile',
  );

  if (!target) {
    throw new Error('User not found');
  }

  authorizeResourceProfile(actor, target, 'VIEW');

  return toProfileResponse(target);
};

export const updateResourceProfile = async (
  actor: ResourceProfileActor,
  targetUserId: string,
  input: UpdateResourceProfileInput,
) => {
  if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
    throw new Error('Invalid user ID');
  }

  if (!mongoose.Types.ObjectId.isValid(actor.id)) {
    throw new Error('Invalid acting user ID');
  }

  const session = await mongoose.startSession();

  try {
    const updatedUser = await session.withTransaction(
      async () => {
        const target = await User.findById(
          targetUserId,
        ).session(session);

        if (!target) {
          throw new Error('User not found');
        }

        authorizeResourceProfile(actor, target, 'UPDATE');

        const existingProfile =
          target.toObject().professionalProfile ?? {
            professionalSummary: '',
            yearsOfExperience: undefined,
            highestQualification: '',
            education: [],
            certifications: [],
            profileCompletedAt: null,
          };

        const updatedProfile = {
          ...existingProfile,
          ...input,
        };

        if (isProfileComplete(updatedProfile)) {
          updatedProfile.profileCompletedAt =
            existingProfile.profileCompletedAt ?? new Date();
        } else {
          updatedProfile.profileCompletedAt = null;
        }

        target.professionalProfile = updatedProfile;

        await target.save({ session });

        await createActivityLog(
          {
            actorId: new mongoose.Types.ObjectId(actor.id),
            action: ActivityAction.PROFESSIONAL_PROFILE_UPDATED,
            resourceType: 'USER',
            resourceId: target._id,
            targetUserId: target._id,
            description: 'Professional profile updated.',
            metadata: {
              updatedFields: Object.keys(input).sort(),
            },
          },
          session,
        );

        return target;
      },
    );

    if (!updatedUser) {
      throw new Error(
        'Professional profile update transaction was not completed.',
      );
    }

    return toProfileResponse(updatedUser);
  } finally {
    await session.endSession();
  }
};
