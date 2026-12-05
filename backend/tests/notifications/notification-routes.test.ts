import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../../src/app.js';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
} from '../../src/modules/users/models/user.model.js';

import { generateAccessToken } from '../../src/modules/auth/services/token.service.js';

import Notification, {
  NotificationCategory,
  NotificationEventType,
} from '../../src/modules/notifications/models/notification.model.js';

import NotificationPreference from '../../src/modules/notifications/models/notification-preference.model.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const mongoUri = process.env.TRAT_TEST_MONGODB_URI;

let recipientToken: string;
let otherUserToken: string;
let recipientId: mongoose.Types.ObjectId;
let otherUserId: mongoose.Types.ObjectId;

const validId = () => new mongoose.Types.ObjectId().toString();

before(async () => {
  assert.ok(mongoUri, 'TRAT_TEST_MONGODB_URI must be configured.');

  const parsedUri = new URL(mongoUri);

  assert.equal(
    parsedUri.pathname.slice(1),
    TEST_DATABASE,
    'Tests must only use the dedicated test database.',
  );

  assert.equal(
    parsedUri.searchParams.get('replicaSet'),
    'rs0',
    'MongoDB replica set rs0 is required.',
  );

  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();

  const recipientUniqueId = validId();
  const otherUniqueId = validId();

  const [recipient, otherUser] = await User.create([
    {
      firstName: 'Notification',
      lastName: 'Recipient',
      email: `${recipientUniqueId}@example.test`,
      passwordHash: 'test-password-hash',
      employeeId: `TRAT-${recipientUniqueId}`,
      role: UserRole.ADMIN,
      designation: 'Notification Route Test Admin',
      accountStatus: AccountStatus.ACTIVE,
      employmentStatus: EmploymentStatus.ACTIVE,
      departmentId: null,
    },
    {
      firstName: 'Other',
      lastName: 'User',
      email: `${otherUniqueId}@example.test`,
      passwordHash: 'test-password-hash',
      employeeId: `TRAT-${otherUniqueId}`,
      role: UserRole.DEVELOPER,
      designation: 'Notification Route Test Developer',
      accountStatus: AccountStatus.ACTIVE,
      employmentStatus: EmploymentStatus.ACTIVE,
      departmentId: null,
    },
  ]);

  recipientId = recipient._id;
  otherUserId = otherUser._id;

  recipientToken = generateAccessToken(recipientId.toString());
  otherUserToken = generateAccessToken(otherUserId.toString());
});

after(async () => {
  try {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
  } finally {
    await mongoose.disconnect();
  }
});

const authenticated = (
  method: 'get' | 'patch',
  path: string,
  token = recipientToken,
) => {
  return request(app)[method](path).set('Authorization', `Bearer ${token}`);
};

const createNotification = async (
  userId: mongoose.Types.ObjectId,
  overrides: Record<string, unknown> = {},
) => {
  return Notification.create({
    recipientId: userId,
    category: NotificationCategory.TASKS,
    eventType: NotificationEventType.TASK_ASSIGNMENT_CREATED,
    title: 'Task notification',
    message: 'You have been assigned a task.',
    metadata: {},
    idempotencyKey: validId(),
    ...overrides,
  });
};

test('rejects unauthenticated requests to all notification endpoints', async () => {
  const notificationId = validId();

  const responses = await Promise.all([
    request(app).get('/api/v1/notifications'),
    request(app).get('/api/v1/notifications/unread-count'),
    request(app).patch('/api/v1/notifications/read-all'),
    request(app).patch('/api/v1/notifications/archive-all'),
    request(app).get('/api/v1/notifications/preferences'),
    request(app)
      .patch('/api/v1/notifications/preferences')
      .send({
        inApp: { TASKS: false },
      }),
    request(app).patch(`/api/v1/notifications/${notificationId}/read`),
    request(app).patch(`/api/v1/notifications/${notificationId}/archive`),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 401);
    assert.equal(response.body.success, false);
  }
});

test('retrieves notifications belonging to the authenticated recipient', async () => {
  await createNotification(recipientId);
  await createNotification(otherUserId);

  const response = await authenticated('get', '/api/v1/notifications');

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.length, 1);
  assert.equal(
    response.body.data[0].recipientId.toString(),
    recipientId.toString(),
  );
});

test('rejects invalid notification pagination parameters', async () => {
  const responses = await Promise.all([
    authenticated('get', '/api/v1/notifications?page=0'),
    authenticated('get', '/api/v1/notifications?page=1.5'),
    authenticated('get', '/api/v1/notifications?limit=0'),
    authenticated('get', '/api/v1/notifications?limit=101'),
  ]);

  for (const response of responses) {
    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
  }
});

test('rejects invalid unreadOnly filters', async () => {
  const response = await authenticated(
    'get',
    '/api/v1/notifications?unreadOnly=yes',
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects invalid notification categories', async () => {
  const response = await authenticated(
    'get',
    '/api/v1/notifications?category=INVALID',
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('returns the unread notification count for the recipient', async () => {
  await Notification.deleteMany({ recipientId });
  await createNotification(recipientId);

  const response = await authenticated(
    'get',
    '/api/v1/notifications/unread-count',
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.count, 1);
});

test('marks all recipient notifications as read', async () => {
  await createNotification(recipientId);

  const response = await authenticated(
    'patch',
    '/api/v1/notifications/read-all',
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const unreadCount = await Notification.countDocuments({
    recipientId,
    readAt: null,
    archivedAt: null,
  });

  assert.equal(unreadCount, 0);
});

test('archives all recipient notifications', async () => {
  await createNotification(recipientId);

  const response = await authenticated(
    'patch',
    '/api/v1/notifications/archive-all',
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const activeCount = await Notification.countDocuments({
    recipientId,
    archivedAt: null,
  });

  assert.equal(activeCount, 0);
});

test('retrieves notification preferences for the authenticated recipient', async () => {
  const response = await authenticated(
    'get',
    '/api/v1/notifications/preferences',
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.ok(response.body.data.inApp);
  assert.ok(response.body.data.email);
});

test('updates notification preferences for the authenticated recipient', async () => {
  const response = await authenticated(
    'patch',
    '/api/v1/notifications/preferences',
  ).send({
    inApp: {
      TASKS: false,
    },
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const preferences = await NotificationPreference.findOne({
    userId: recipientId,
  }).lean();

  assert.equal(preferences?.inApp.TASKS, false);
});

test('rejects empty notification preference updates', async () => {
  const response = await authenticated(
    'patch',
    '/api/v1/notifications/preferences',
  ).send({});

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects unknown notification preference categories', async () => {
  const response = await authenticated(
    'patch',
    '/api/v1/notifications/preferences',
  ).send({
    inApp: {
      UNKNOWN: false,
    },
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects invalid notification IDs when marking as read', async () => {
  const response = await authenticated(
    'patch',
    '/api/v1/notifications/not-an-object-id/read',
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('rejects invalid notification IDs when archiving', async () => {
  const response = await authenticated(
    'patch',
    '/api/v1/notifications/not-an-object-id/archive',
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
});

test('does not allow one user to mark another user notification as read', async () => {
  const notification = await createNotification(otherUserId);

  const response = await authenticated(
    'patch',
    `/api/v1/notifications/${notification._id}/read`,
  );

  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
});

test('does not allow one user to archive another user notification', async () => {
  const notification = await createNotification(otherUserId);

  const response = await authenticated(
    'patch',
    `/api/v1/notifications/${notification._id}/archive`,
  );

  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
});

test('does not allow request bodies to override the authenticated recipient', async () => {
  await createNotification(otherUserId);

  const response = await authenticated(
    'get',
    `/api/v1/notifications?recipientId=${otherUserId.toString()}`,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 0);
});

test('applies CORS headers to notification API responses', async () => {
  const clientOrigin =
    process.env.CLIENT_URL ?? 'http://localhost:5173';

  const response = await request(app)
    .get('/api/v1/notifications/unread-count')
    .set('Authorization', `Bearer ${recipientToken}`)
    .set('Origin', clientOrigin);

  assert.equal(response.status, 200);

  assert.equal(
    response.headers['access-control-allow-origin'],
    clientOrigin,
  );

  assert.equal(
    response.headers['access-control-allow-credentials'],
    'true',
  );
});
test('applies CORS headers to malformed JSON parser errors', async () => {
  const clientOrigin =
    process.env.CLIENT_URL ?? 'http://localhost:5173';

  const response = await request(app)
    .post('/api/v1/notifications')
    .set('Origin', clientOrigin)
    .set('Content-Type', 'application/json')
    .send('{"invalid":');

  assert.equal(response.status, 400);

  assert.equal(
    response.headers['access-control-allow-origin'],
    clientOrigin,
  );

  assert.equal(
    response.headers['access-control-allow-credentials'],
    'true',
  );
});
