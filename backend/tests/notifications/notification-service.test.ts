import test, { before, beforeEach, after } from 'node:test';

import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import User, {
  UserRole,
  AccountStatus,
  EmploymentStatus,
} from '../../src/modules/users/models/user.model.js';

import Notification, {
  NotificationCategory,
  NotificationEventType,
} from '../../src/modules/notifications/models/notification.model.js';

import NotificationPreference from '../../src/modules/notifications/models/notification-preference.model.js';

import EmailOutbox from '../../src/modules/notifications/models/email-outbox.model.js';

import { createNotification } from '../../src/modules/notifications/services/notification.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';

let recipientId: mongoose.Types.ObjectId;

const createUser = async () => {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    firstName: 'Notification',
    lastName: 'Test',
    email: `notification-${uniqueId}@example.test`,
    passwordHash: 'test-password-hash',
    employeeId: `NOTIFY-${uniqueId}`,
    designation: 'Software Developer',
    role: UserRole.DEVELOPER,
    accountStatus: AccountStatus.ACTIVE,
    employmentStatus: EmploymentStatus.ACTIVE,
    departmentId: null,
    weeklyCapacityHours: 40,
  });
};

const notificationInput = (overrides: Record<string, unknown> = {}) => ({
  recipientId,
  category: NotificationCategory.TASKS,
  eventType: NotificationEventType.TASK_ASSIGNMENT_CREATED,
  title: 'New task assigned',
  message: 'You have been assigned a new task.',
  idempotencyKey: 'task-assignment-001',
  entityType: 'TASK',
  entityId: new mongoose.Types.ObjectId(),
  actionUrl: '/tasks/123',
  metadata: { taskName: 'Build API' },
  email: {
    recipientEmail: 'developer@example.test',
    subject: 'New task assigned',
    template: 'task-assignment',
    payload: {
      text: 'You have been assigned a new task.',
    },
  },
  ...overrides,
});

before(async () => {
  const uri = process.env.TRAT_TEST_MONGODB_URI;

  assert.ok(uri, 'TRAT_TEST_MONGODB_URI must be configured.');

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

  await mongoose.connection.dropDatabase();

  await Promise.all([
    User.init(),
    Notification.init(),
    NotificationPreference.init(),
    EmailOutbox.init(),
  ]);
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Notification.deleteMany({}),
    NotificationPreference.deleteMany({}),
    EmailOutbox.deleteMany({}),
  ]);

  const user = await createUser();
  recipientId = user._id;
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('creates an in-app notification and queues an email', async () => {
  const result = await createNotification(notificationInput());

  assert.ok(result.notification);
  assert.equal(result.emailQueued, true);

  assert.equal(await Notification.countDocuments({ recipientId }), 1);

  assert.equal(await EmailOutbox.countDocuments({ userId: recipientId }), 1);

  const notification = await Notification.findOne({ recipientId });

  assert.equal(notification?.title, 'New task assigned');
  assert.equal(notification?.actionUrl, '/tasks/123');

  const email = await EmailOutbox.findOne({ userId: recipientId });

  assert.equal(email?.recipientEmail, 'developer@example.test');
  assert.equal(email?.subject, 'New task assigned');
});

test('does not create duplicate records for the same event', async () => {
  const input = notificationInput();

  await createNotification(input);
  await createNotification(input);

  assert.equal(await Notification.countDocuments({ recipientId }), 1);

  assert.equal(await EmailOutbox.countDocuments({ userId: recipientId }), 1);
});

test('respects independent in-app and email preferences', async () => {
  await NotificationPreference.create({
    userId: recipientId,
    inApp: {
      [NotificationCategory.TASKS]: false,
    },
    email: {
      [NotificationCategory.TASKS]: true,
    },
  });

  const result = await createNotification(
    notificationInput({
      idempotencyKey: 'task-preference-001',
    }),
  );

  assert.equal(result.notification, null);
  assert.equal(result.emailQueued, true);

  assert.equal(await Notification.countDocuments({ recipientId }), 0);

  assert.equal(await EmailOutbox.countDocuments({ userId: recipientId }), 1);
});

test('does not queue email when email notifications are disabled', async () => {
  await NotificationPreference.create({
    userId: recipientId,
    inApp: {
      [NotificationCategory.TASKS]: true,
    },
    email: {
      [NotificationCategory.TASKS]: false,
    },
  });

  const result = await createNotification(
    notificationInput({
      idempotencyKey: 'task-email-disabled-001',
    }),
  );

  assert.ok(result.notification);
  assert.equal(result.emailQueued, false);

  assert.equal(await Notification.countDocuments({ recipientId }), 1);

  assert.equal(await EmailOutbox.countDocuments({ userId: recipientId }), 0);
});

test('rejects an external action URL', async () => {
  await assert.rejects(
    () =>
      createNotification(
        notificationInput({
          actionUrl: 'https://malicious.example.test',
        }),
      ),
    /safe relative path/,
  );

  assert.equal(await Notification.countDocuments({ recipientId }), 0);
});

test('rejects a protocol-relative action URL', async () => {
  await assert.rejects(
    () =>
      createNotification(
        notificationInput({
          actionUrl: '//malicious.example.test/path',
        }),
      ),
    /safe relative path/,
  );
});

test('rejects an idempotency key longer than 194 characters', async () => {
  await assert.rejects(
    () =>
      createNotification(
        notificationInput({
          idempotencyKey: 'a'.repeat(195),
        }),
      ),
    /must not exceed 194 characters/,
  );
});

test('rejects an empty idempotency key', async () => {
  await assert.rejects(
    () =>
      createNotification(
        notificationInput({
          idempotencyKey: '   ',
        }),
      ),
    /idempotency key is required/,
  );
});
