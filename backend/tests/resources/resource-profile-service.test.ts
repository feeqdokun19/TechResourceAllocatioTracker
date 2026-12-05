import test, {
  before,
  beforeEach,
  after,
} from 'node:test';

import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  UserRole,
  AccountStatus,
  EmploymentStatus,
  ManagerScope,
} from '../../src/modules/users/models/user.model.js';

import ActivityLog, {
  ActivityAction,
} from '../../src/modules/audit/models/activity-log.model.js';

import Department, {
  DepartmentStatus,
} from '../../src/modules/departments/models/department.model.js';

import {
  getResourceProfile,
  updateResourceProfile,
} from '../../src/modules/users/services/resource-profile.service.js';

import type {
  ResourceProfileActor,
} from '../../src/modules/users/policies/resource-profile.policy.js';

const TEST_DATABASE = 'tech_resource_tracker_test';

let connection: mongoose.Connection;

let departmentId: mongoose.Types.ObjectId;
let otherDepartmentId: mongoose.Types.ObjectId;

let superAdminId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let centralManagerId: mongoose.Types.ObjectId;
let departmentalManagerId: mongoose.Types.ObjectId;
let miniAdminId: mongoose.Types.ObjectId;
let developerId: mongoose.Types.ObjectId;
let stakeholderId: mongoose.Types.ObjectId;
let anotherDeveloperId: mongoose.Types.ObjectId;

const createUser = async (
  overrides: Record<string, unknown> = {},
) => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Test',
    lastName: 'User',
    email: `profile-${uniqueId}@example.com`,
    passwordHash: 'test-password-hash',
    employeeId: `PROFILE-${uniqueId}`,
    designation: 'Software Developer',
    role: UserRole.DEVELOPER,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId,
    weeklyCapacityHours: 40,
    ...overrides,
  });
};

const createActor = async (
  userId: mongoose.Types.ObjectId,
): Promise<ResourceProfileActor> => {
  const user = await User.findById(userId);

  assert.ok(user);

  return {
    id: user._id.toString(),
    role: user.role,
    departmentId: user.departmentId?.toString() ?? null,
    managerScope: user.managerScope,
  };
};

before(async () => {
  const uri = process.env.TRAT_TEST_MONGODB_URI;

  assert.ok(
    uri,
    'TRAT_TEST_MONGODB_URI must be configured.',
  );

  const parsedUri = new URL(uri);

  assert.equal(
    parsedUri.pathname.replace('/', ''),
    TEST_DATABASE,
    'Tests must use the dedicated test database.',
  );

  assert.equal(
    parsedUri.searchParams.get('replicaSet'),
    'rs0',
    'Tests require the rs0 replica set.',
  );

  await mongoose.connect(uri);

  connection = mongoose.connection;

  await connection.dropDatabase();

  await Promise.all([
    User.init(),
    Department.init(),
    ActivityLog.init(),
  ]);

  const department = await Department.create({
    name: 'Engineering',
    code: 'ENG',
    status: DepartmentStatus.ACTIVE,
  });

  const otherDepartment = await Department.create({
    name: 'Operations',
    code: 'OPS',
    status: DepartmentStatus.ACTIVE,
  });

  departmentId = department._id;
  otherDepartmentId = otherDepartment._id;

  const superAdmin = await createUser({
    role: UserRole.SUPER_ADMIN,
    departmentId: null,
  });

  const admin = await createUser({
    role: UserRole.ADMIN,
    departmentId: null,
  });

  const centralManager = await createUser({
    role: UserRole.RESOURCE_MANAGER,
    departmentId: null,
    managerScope: ManagerScope.CENTRAL,
  });

  const departmentalManager = await createUser({
    role: UserRole.RESOURCE_MANAGER,
    departmentId,
    managerScope: ManagerScope.DEPARTMENTAL,
  });

  const miniAdmin = await createUser({
    role: UserRole.MINI_ADMIN,
  });

  const developer = await createUser({
    role: UserRole.DEVELOPER,
  });

  const stakeholder = await createUser({
    role: UserRole.STAKEHOLDER,
  });

  const anotherDeveloper = await createUser({
    role: UserRole.DEVELOPER,
  });

  superAdminId = superAdmin._id;
  adminId = admin._id;
  centralManagerId = centralManager._id;
  departmentalManagerId = departmentalManager._id;
  miniAdminId = miniAdmin._id;
  developerId = developer._id;
  stakeholderId = stakeholder._id;
  anotherDeveloperId = anotherDeveloper._id;
});

beforeEach(async () => {
  await User.updateMany(
    {},
    {
      $set: {
        professionalProfile: {
          professionalSummary: '',
          yearsOfExperience: 0,
          highestQualification: '',
          education: [],
          certifications: [],
          profileCompletedAt: null,
        },
      },
    },
  );
  await ActivityLog.deleteMany({});
});

test('creates a professional profile and sets completion timestamp', async () => {
  const actor = await createActor(developerId);

  const result = await updateResourceProfile(
    actor,
    developerId.toString(),
    {
      professionalSummary: 'Experienced backend software developer',
      yearsOfExperience: 5,
      highestQualification: 'BSc Computer Science',
    },
  );

  assert.equal(
    result.professionalProfile?.professionalSummary,
    'Experienced backend software developer',
  );

  assert.equal(
    result.professionalProfile?.yearsOfExperience,
    5,
  );

  assert.ok(
    result.professionalProfile?.profileCompletedAt,
  );
});

test('preserves existing profile information during partial updates', async () => {
  const actor = await createActor(developerId);

  await updateResourceProfile(
    actor,
    developerId.toString(),
    {
      professionalSummary: 'Backend software developer',
      yearsOfExperience: 5,
      highestQualification: 'BSc Computer Science',
    },
  );

  const result = await updateResourceProfile(
    actor,
    developerId.toString(),
    {
      education: [
        {
          institution: 'University of Lagos',
          qualification: 'BSc',
          fieldOfStudy: 'Computer Science',
          startYear: 2015,
          endYear: 2019,
        },
      ],
    },
  );

  assert.equal(
    result.professionalProfile?.professionalSummary,
    'Backend software developer',
  );

  assert.equal(
    result.professionalProfile?.yearsOfExperience,
    5,
  );

  assert.equal(
    result.professionalProfile?.education.length,
    1,
  );

  assert.ok(
    result.professionalProfile?.profileCompletedAt,
  );
});

test('accepts zero years of experience as a completed profile', async () => {
  const actor = await createActor(developerId);

  const result = await updateResourceProfile(
    actor,
    developerId.toString(),
    {
      professionalSummary: 'Entry-level software developer',
      yearsOfExperience: 0,
      highestQualification: 'BSc Computer Science',
    },
  );

  assert.equal(
    result.professionalProfile?.yearsOfExperience,
    0,
  );

  assert.ok(
    result.professionalProfile?.profileCompletedAt,
  );
});

test('does not mark an incomplete profile as completed', async () => {
  const actor = await createActor(developerId);

  const result = await updateResourceProfile(
    actor,
    developerId.toString(),
    {
      professionalSummary: 'Junior software developer',
    },
  );

  assert.equal(
    result.professionalProfile?.professionalSummary,
    'Junior software developer',
  );

  assert.equal(
    result.professionalProfile?.profileCompletedAt,
    null,
  );
});

test('saves professional certification details and dates', async () => {
  const actor = await createActor(developerId);

  const issueDate = new Date('2024-01-15T00:00:00.000Z');
  const expiryDate = new Date('2027-01-15T00:00:00.000Z');

  const result = await updateResourceProfile(
    actor,
    developerId.toString(),
    {
      certifications: [
        {
          name: 'AWS Certified Developer',
          issuingOrganization: 'Amazon Web Services',
          issueDate,
          expiryDate,
          credentialId: 'AWS-DEV-2024',
        },
      ],
    },
  );

  const certification =
    result.professionalProfile?.certifications[0];

  assert.ok(certification);
  assert.equal(certification.name, 'AWS Certified Developer');
  assert.equal(
    certification.issuingOrganization,
    'Amazon Web Services',
  );
  assert.equal(certification.credentialId, 'AWS-DEV-2024');
  assert.equal(
    new Date(certification.issueDate!).toISOString(),
    issueDate.toISOString(),
  );
  assert.equal(
    new Date(certification.expiryDate!).toISOString(),
    expiryDate.toISOString(),
  );
});

test('retrieves a profile without exposing sensitive account fields', async () => {
  const actor = await createActor(developerId);

  await updateResourceProfile(
    actor,
    developerId.toString(),
    {
      professionalSummary: 'Backend developer',
      yearsOfExperience: 4,
      highestQualification: 'BSc Computer Science',
    },
  );

  const result = await getResourceProfile(
    actor,
    developerId.toString(),
  );

  assert.equal(result.userId.toString(), developerId.toString());
  assert.equal(result.firstName, 'Test');
  assert.equal(
    result.professionalProfile?.professionalSummary,
    'Backend developer',
  );

  assert.equal('passwordHash' in result, false);
  assert.equal('email' in result, false);
});

test('rejects invalid user IDs', async () => {
  const actor = await createActor(developerId);

  await assert.rejects(
    getResourceProfile(actor, 'invalid-user-id'),
    {
      message: 'Invalid user ID',
    },
  );

  await assert.rejects(
    updateResourceProfile(actor, 'invalid-user-id', {
      professionalSummary: 'Test summary',
    }),
    {
      message: 'Invalid user ID',
    },
  );
});

test('rejects requests for a user who does not exist', async () => {
  const actor = await createActor(developerId);
  const nonexistentUserId = new mongoose.Types.ObjectId().toString();

  await assert.rejects(
    getResourceProfile(actor, nonexistentUserId),
    {
      message: 'User not found',
    },
  );

  await assert.rejects(
    updateResourceProfile(actor, nonexistentUserId, {
      professionalSummary: 'Test summary',
    }),
    {
      message: 'User not found',
    },
  );
});

test('allows SUPER_ADMIN to retrieve profiles across departments', async () => {
  await User.findByIdAndUpdate(
    anotherDeveloperId,
    { departmentId: otherDepartmentId },
  );

  const actor = await createActor(superAdminId);

  const result = await getResourceProfile(
    actor,
    anotherDeveloperId.toString(),
  );

  assert.equal(
    result.userId.toString(),
    anotherDeveloperId.toString(),
  );

  assert.equal(
    result.departmentId?.toString(),
    otherDepartmentId.toString(),
  );
});

test('allows ADMIN to update profiles across departments', async () => {
  await User.findByIdAndUpdate(
    anotherDeveloperId,
    { departmentId: otherDepartmentId },
  );

  const actor = await createActor(adminId);

  const result = await updateResourceProfile(
    actor,
    anotherDeveloperId.toString(),
    {
      professionalSummary: 'Updated by administrator',
      yearsOfExperience: 6,
      highestQualification: 'BSc Computer Science',
    },
  );

  assert.equal(
    result.professionalProfile?.professionalSummary,
    'Updated by administrator',
  );

  assert.ok(
    result.professionalProfile?.profileCompletedAt,
  );
});

test('allows CENTRAL RESOURCE_MANAGER to access profiles across departments', async () => {
  await User.findByIdAndUpdate(
    anotherDeveloperId,
    { departmentId: otherDepartmentId },
  );

  const actor = await createActor(centralManagerId);

  const result = await getResourceProfile(
    actor,
    anotherDeveloperId.toString(),
  );

  assert.equal(
    result.userId.toString(),
    anotherDeveloperId.toString(),
  );

  assert.equal(
    result.departmentId?.toString(),
    otherDepartmentId.toString(),
  );
});

test('allows DEPARTMENTAL RESOURCE_MANAGER to access profiles within their department', async () => {
  const actor = await createActor(departmentalManagerId);

  const result = await getResourceProfile(
    actor,
    developerId.toString(),
  );

  assert.equal(
    result.userId.toString(),
    developerId.toString(),
  );

  assert.equal(
    result.departmentId?.toString(),
    departmentId.toString(),
  );
});

test('denies DEPARTMENTAL RESOURCE_MANAGER access to another department', async () => {
  await User.findByIdAndUpdate(
    anotherDeveloperId,
    { departmentId: otherDepartmentId },
  );

  const actor = await createActor(departmentalManagerId);

  await assert.rejects(
    getResourceProfile(
      actor,
      anotherDeveloperId.toString(),
    ),
    {
      message: 'You can only access profiles within your department',
    },
  );

  await assert.rejects(
    updateResourceProfile(
      actor,
      anotherDeveloperId.toString(),
      {
        professionalSummary: 'Unauthorized update',
      },
    ),
    {
      message: 'You can only access profiles within your department',
    },
  );
});

test('denies DEVELOPER access to another users professional profile', async () => {
  const actor = await createActor(developerId);

  await assert.rejects(
    getResourceProfile(
      actor,
      anotherDeveloperId.toString(),
    ),
    {
      message: 'You can only access your own professional profile',
    },
  );

  await assert.rejects(
    updateResourceProfile(
      actor,
      anotherDeveloperId.toString(),
      {
        professionalSummary: 'Unauthorized update',
      },
    ),
    {
      message: 'You can only access your own professional profile',
    },
  );
});

test('denies MINI_ADMIN access to professional profiles', async () => {
  const actor = await createActor(miniAdminId);

  await assert.rejects(
    getResourceProfile(
      actor,
      developerId.toString(),
    ),
    {
      message: 'You are not authorized to access professional profiles',
    },
  );

  await assert.rejects(
    updateResourceProfile(
      actor,
      developerId.toString(),
      {
        professionalSummary: 'Unauthorized update',
      },
    ),
    {
      message: 'You are not authorized to access professional profiles',
    },
  );
});

test('denies STAKEHOLDER access to professional profiles', async () => {
  const actor = await createActor(stakeholderId);

  await assert.rejects(
    getResourceProfile(
      actor,
      developerId.toString(),
    ),
    {
      message: 'You are not authorized to access professional profiles',
    },
  );

  await assert.rejects(
    updateResourceProfile(
      actor,
      developerId.toString(),
      {
        professionalSummary: 'Unauthorized update',
      },
    ),
    {
      message: 'You are not authorized to access professional profiles',
    },
  );
});

after(async () => {
  if (connection) {
    await connection.dropDatabase();
  }

  await mongoose.disconnect();
});

test('records a professional profile audit event without storing profile values', async () => {
  const actor = await createActor(developerId);

  await updateResourceProfile(
    actor,
    developerId.toString(),
    {
      professionalSummary: 'Confidential professional summary',
      yearsOfExperience: 5,
      highestQualification: 'BSc Computer Science',
    },
  );

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.PROFESSIONAL_PROFILE_UPDATED,
    resourceId: developerId,
  });

  assert.ok(auditLog);
  assert.equal(auditLog.actorId.toString(), developerId.toString());
  assert.equal(auditLog.targetUserId?.toString(), developerId.toString());
  assert.equal(auditLog.resourceType, 'USER');
  assert.equal(
    auditLog.description,
    'Professional profile updated.',
  );

  assert.deepEqual(
    auditLog.metadata?.updatedFields,
    [
      'highestQualification',
      'professionalSummary',
      'yearsOfExperience',
    ],
  );

  assert.equal(
    JSON.stringify(auditLog.metadata).includes(
      'Confidential professional summary',
    ),
    false,
  );
});

test('rolls back a professional profile update when audit logging fails', async () => {
  const actor = await createActor(developerId);
  const originalCreate = ActivityLog.create;

  try {
    ActivityLog.create = (async () => {
      throw new Error(
        'Forced audit-log failure for professional profile test.',
      );
    }) as typeof ActivityLog.create;

    await assert.rejects(
      updateResourceProfile(
        actor,
        developerId.toString(),
        {
          professionalSummary: 'This update must be rolled back',
          yearsOfExperience: 5,
          highestQualification: 'BSc Computer Science',
        },
      ),
      /Forced audit-log failure for professional profile test/,
    );
  } finally {
    ActivityLog.create = originalCreate;
  }

  const unchangedUser = await User.findById(developerId);

  assert.equal(
    unchangedUser?.professionalProfile?.professionalSummary,
    '',
  );
  assert.equal(
    unchangedUser?.professionalProfile?.yearsOfExperience,
    0,
  );
  assert.equal(
    unchangedUser?.professionalProfile?.highestQualification,
    '',
  );
  assert.equal(
    unchangedUser?.professionalProfile?.profileCompletedAt,
    null,
  );

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.PROFESSIONAL_PROFILE_UPDATED,
    resourceId: developerId,
  });

  assert.equal(auditLog, null);
});