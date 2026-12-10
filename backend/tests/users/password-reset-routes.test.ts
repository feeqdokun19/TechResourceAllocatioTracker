import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import request from 'supertest'
import bcrypt from 'bcryptjs'
import { createHash, randomUUID } from 'node:crypto'

import app from '../../src/app.js'

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js'

import RefreshToken from '../../src/modules/auth/models/refresh-token.model.js'

import ActivityLog, {
  ActivityAction,
} from '../../src/modules/audit/models/activity-log.model.js'

import { generateAccessToken } from '../../src/modules/auth/services/token.service.js'

const TEST_DATABASE = 'tech_resource_tracker_test'
const mongoUri = process.env.TRAT_TEST_MONGODB_URI

const createUser = async (role: UserRole = UserRole.DEVELOPER) => {
  const uniqueId = randomUUID()

  return User.create({
    firstName: 'Password',
    lastName: 'Reset Route Test',
    email: `${uniqueId}@example.test`,
    passwordHash: await bcrypt.hash('Original-Password-123!', 4),
    employeeId: `TRAT-${uniqueId}`,
    role,
    designation: 'Password Reset Integration Test',
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId: null,
    tokenVersion: 0,
    mustChangePassword: false,
  })
}

const tokenFor = (user: {
  _id: mongoose.Types.ObjectId
  tokenVersion?: number
}) => generateAccessToken(user._id.toString(), user.tokenVersion ?? 0)

const authenticatedPost = (path: string, token: string) =>
  request(app).post(path).set('Authorization', `Bearer ${token}`)

const createRefreshToken = async (userId: mongoose.Types.ObjectId) => {
  const rawToken = randomUUID()

  const tokenHash = createHash('sha256')
    .update(rawToken)
    .digest('hex')

  return RefreshToken.create({
    userId,
    tokenHash,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  })
}

before(async () => {
  assert.ok(mongoUri, 'TRAT_TEST_MONGODB_URI must be configured.')

  const parsedUri = new URL(mongoUri)

  assert.equal(
    parsedUri.pathname.slice(1),
    TEST_DATABASE,
    'Tests must only use the dedicated test database.',
  )

  assert.equal(
    parsedUri.searchParams.get('replicaSet'),
    'rs0',
    'MongoDB replica set rs0 is required.',
  )

  await mongoose.connect(mongoUri)
  await mongoose.connection.dropDatabase()

  await User.init()
  await RefreshToken.init()
  await ActivityLog.init()
})

after(async () => {
  try {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase()
    }
  } finally {
    await mongoose.disconnect()
  }
})

test('rejects unauthenticated password reset requests', async () => {
  const response = await request(app).post(
    `/api/v1/users/${new mongoose.Types.ObjectId()}/reset-password`,
  )

  assert.equal(response.status, 401)
  assert.equal(response.body.success, false)
})

test('rejects password reset requests from non-administrators', async () => {
  const developer = await createUser(UserRole.DEVELOPER)
  const target = await createUser()

  const response = await authenticatedPost(
    `/api/v1/users/${target._id}/reset-password`,
    tokenFor(developer),
  )

  assert.equal(response.status, 403)
  assert.equal(response.body.success, false)

  const unchangedTarget = await User.findById(target._id)

  assert.equal(unchangedTarget?.tokenVersion, 0)
  assert.equal(unchangedTarget?.mustChangePassword, false)
})

test('rejects invalid target user IDs', async () => {
  const admin = await createUser(UserRole.ADMIN)

  const response = await authenticatedPost(
    '/api/v1/users/invalid-id/reset-password',
    tokenFor(admin),
  )

  assert.equal(response.status, 400)
  assert.equal(response.body.success, false)
})

test('allows ADMIN to reset an ordinary account through the API', async () => {
  const admin = await createUser(UserRole.ADMIN)
  const target = await createUser(UserRole.DEVELOPER)

  const oldAccessToken = tokenFor(target)
  const refreshToken = await createRefreshToken(target._id)

  const response = await authenticatedPost(
    `/api/v1/users/${target._id}/reset-password`,
    tokenFor(admin),
  )

  assert.equal(response.status, 200)
  assert.equal(response.body.success, true)
  assert.equal(response.body.data.user.userId, target._id.toString())
  assert.equal(response.body.data.user.email, target.email)
  assert.equal(typeof response.body.data.temporaryPassword, 'string')
  assert.ok(response.body.data.temporaryPassword.length >= 32)

  const updatedTarget = await User.findById(target._id).select('+passwordHash')

  assert.ok(updatedTarget)
  assert.equal(updatedTarget.tokenVersion, 1)
  assert.equal(updatedTarget.mustChangePassword, true)

  assert.equal(
    await bcrypt.compare(
      response.body.data.temporaryPassword,
      updatedTarget.passwordHash,
    ),
    true,
  )

  const updatedRefreshToken = await RefreshToken.findById(refreshToken._id)

  assert.ok(updatedRefreshToken?.revokedAt)

  const oldAccessResponse = await request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${oldAccessToken}`)

  assert.equal(oldAccessResponse.status, 401)

  const auditLog = await ActivityLog.findOne({
    action: ActivityAction.PASSWORD_RESET,
    actorId: admin._id,
    resourceId: target._id,
  })

  assert.ok(auditLog)
  assert.equal(auditLog.metadata?.forcedPasswordChange, true)

  assert.equal(
    JSON.stringify(auditLog.toObject()).includes(
      response.body.data.temporaryPassword,
    ),
    false,
  )
})

test('allows SUPER_ADMIN to reset an ADMIN account through the API', async () => {
  const superAdmin = await createUser(UserRole.SUPER_ADMIN)
  const targetAdmin = await createUser(UserRole.ADMIN)

  const response = await authenticatedPost(
    `/api/v1/users/${targetAdmin._id}/reset-password`,
    tokenFor(superAdmin),
  )

  assert.equal(response.status, 200)
  assert.equal(response.body.success, true)
  assert.equal(response.body.data.user.role, UserRole.ADMIN)

  const updatedTarget = await User.findById(targetAdmin._id)

  assert.equal(updatedTarget?.tokenVersion, 1)
  assert.equal(updatedTarget?.mustChangePassword, true)

  // Remove this test's Super Admin fixture before the next test.
  await User.deleteOne({ _id: superAdmin._id })
})

test('prevents ADMIN from resetting a SUPER_ADMIN password', async () => {
  const admin = await createUser(UserRole.ADMIN)
  const superAdmin = await createUser(UserRole.SUPER_ADMIN)

  const response = await authenticatedPost(
    `/api/v1/users/${superAdmin._id}/reset-password`,
    tokenFor(admin),
  )

  assert.equal(response.status, 403)
  assert.equal(response.body.success, false)

  const unchangedTarget = await User.findById(superAdmin._id).select(
    '+passwordHash',
  )

  assert.ok(unchangedTarget)
  assert.equal(unchangedTarget.tokenVersion, 0)
  assert.equal(unchangedTarget.mustChangePassword, false)

  assert.equal(
    await bcrypt.compare(
      'Original-Password-123!',
      unchangedTarget.passwordHash,
    ),
    true,
  )
})

test('prevents administrators from resetting their own password', async () => {
  const admin = await createUser(UserRole.ADMIN)

  const response = await authenticatedPost(
    `/api/v1/users/${admin._id}/reset-password`,
    tokenFor(admin),
  )

  assert.equal(response.status, 400)
  assert.equal(response.body.success, false)

  const unchangedAdmin = await User.findById(admin._id)

  assert.equal(unchangedAdmin?.tokenVersion, 0)
  assert.equal(unchangedAdmin?.mustChangePassword, false)
})
