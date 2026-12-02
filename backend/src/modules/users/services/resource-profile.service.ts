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

  const target = await User.findById(targetUserId);

  if (!target) {
    throw new Error('User not found');
  }

  authorizeResourceProfile(actor, target, 'UPDATE');

  const existingProfile = target.toObject().professionalProfile ?? {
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

  await target.save();

  return toProfileResponse(target);
};
