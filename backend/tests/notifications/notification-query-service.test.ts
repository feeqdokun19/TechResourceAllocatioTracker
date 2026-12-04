import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import Notification, {
  NotificationCategory,
  NotificationEventType,
} from '../../src/modules/notifications/models/notification.model.js';

import {
  listNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  archiveNotification,
  archiveAllNotifications,
} from '../../src/modules/notifications/services/notification-query.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const TEST_URI = process.env.TRAT_TEST_MONGODB_URI;

let recipientId: mongoose.Types.ObjectId;
let anotherRecipientId: mongoose.Types.ObjectId;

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
    idempotencyKey: new mongoose.Types.ObjectId().toString(),
    ...overrides,
  });
};

before(async () => {
  if (!TEST_URI) {
    throw new Error('TRAT_TEST_MONGODB_URI is required');
  }

  const parsedUri = new URL(TEST_URI);

  assert.equal(parsedUri.pathname.replace('/', ''), TEST_DATABASE);
  assert.equal(parsedUri.searchParams.get('replicaSet'), 'rs0');

  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await Notification.init();
});

beforeEach(async () => {
  await Notification.deleteMany({});

  recipientId = new mongoose.Types.ObjectId();
  anotherRecipientId = new mongoose.Types.ObjectId();
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('lists only notifications belonging to the recipient', async () => {
  await createNotification(recipientId);
  await createNotification(recipientId);
  await createNotification(anotherRecipientId);

  const result = await listNotifications(recipientId);

  assert.equal(result.notifications.length, 2);
  assert.equal(result.pagination.total, 2);
});

test('excludes archived notifications from the list', async () => {
  await createNotification(recipientId);
  await createNotification(recipientId, {
    archivedAt: new Date(),
  });

  const result = await listNotifications(recipientId);

  assert.equal(result.notifications.length, 1);
  assert.equal(result.pagination.total, 1);
});

test('filters notifications by unread status', async () => {
  await createNotification(recipientId);
  await createNotification(recipientId, {
    readAt: new Date(),
  });

  const result = await listNotifications(recipientId, {
    unreadOnly: true,
  });

  assert.equal(result.notifications.length, 1);
  assert.equal(result.notifications[0].readAt, null);
});

test('filters notifications by category', async () => {
  await createNotification(recipientId, {
    category: NotificationCategory.TASKS,
  });

  await createNotification(recipientId, {
    category: NotificationCategory.SKILLS,
    eventType: NotificationEventType.EMPLOYEE_SKILL_ADDED,
  });

  const result = await listNotifications(recipientId, {
    category: NotificationCategory.SKILLS,
  });

  assert.equal(result.notifications.length, 1);
  assert.equal(result.notifications[0].category, NotificationCategory.SKILLS);
});

test('supports pagination and reports page metadata', async () => {
  await Promise.all(
    Array.from({ length: 5 }, () => createNotification(recipientId)),
  );

  const firstPage = await listNotifications(recipientId, {
    page: 1,
    limit: 2,
  });

  const secondPage = await listNotifications(recipientId, {
    page: 2,
    limit: 2,
  });

  assert.equal(firstPage.notifications.length, 2);
  assert.equal(firstPage.pagination.total, 5);
  assert.equal(firstPage.pagination.totalPages, 3);
  assert.equal(firstPage.pagination.hasNextPage, true);
  assert.equal(firstPage.pagination.hasPreviousPage, false);

  assert.equal(secondPage.notifications.length, 2);
  assert.equal(secondPage.pagination.hasNextPage, true);
  assert.equal(secondPage.pagination.hasPreviousPage, true);

  assert.notEqual(
    firstPage.notifications[0]._id.toString(),
    secondPage.notifications[0]._id.toString(),
  );
});

test('normalizes invalid pagination values and caps the page size', async () => {
  const result = await listNotifications(recipientId, {
    page: 0,
    limit: 500,
  });

  assert.equal(result.pagination.page, 1);
  assert.equal(result.pagination.limit, 100);
});

test('returns zero total pages when there are no notifications', async () => {
  const result = await listNotifications(recipientId);

  assert.equal(result.pagination.total, 0);
  assert.equal(result.pagination.totalPages, 0);
  assert.equal(result.pagination.hasNextPage, false);
  assert.equal(result.pagination.hasPreviousPage, false);
});

test('counts only unread and non-archived notifications for the recipient', async () => {
  await createNotification(recipientId);
  await createNotification(recipientId);
  await createNotification(recipientId, {
    readAt: new Date(),
  });
  await createNotification(recipientId, {
    archivedAt: new Date(),
  });
  await createNotification(anotherRecipientId);

  const count = await getUnreadNotificationCount(recipientId);

  assert.equal(count, 2);
});

test('marks a recipient notification as read', async () => {
  const notification = await createNotification(recipientId);

  const updated = await markNotificationAsRead(recipientId, notification._id);

  assert.ok(updated);
  assert.ok(updated.readAt);
});

test('does not mark another recipient notification as read', async () => {
  const notification = await createNotification(anotherRecipientId);

  const updated = await markNotificationAsRead(recipientId, notification._id);

  assert.equal(updated, null);

  const unchanged = await Notification.findById(notification._id);
  assert.equal(unchanged?.readAt, null);
});

test('does not mark an archived notification as read', async () => {
  const notification = await createNotification(recipientId, {
    archivedAt: new Date(),
  });

  const updated = await markNotificationAsRead(recipientId, notification._id);

  assert.equal(updated, null);
});

test('marks all active recipient notifications as read', async () => {
  await createNotification(recipientId);
  await createNotification(recipientId);
  await createNotification(recipientId, {
    archivedAt: new Date(),
  });
  await createNotification(anotherRecipientId);

  const result = await markAllNotificationsAsRead(recipientId);

  assert.equal(result.modifiedCount, 2);
  assert.equal(await getUnreadNotificationCount(recipientId), 0);

  const otherUserUnread = await getUnreadNotificationCount(anotherRecipientId);

  assert.equal(otherUserUnread, 1);
});

test('archives a recipient notification', async () => {
  const notification = await createNotification(recipientId);

  const updated = await archiveNotification(recipientId, notification._id);

  assert.ok(updated);
  assert.ok(updated.archivedAt);

  const result = await listNotifications(recipientId);
  assert.equal(result.pagination.total, 0);
});

test('does not archive another recipient notification', async () => {
  const notification = await createNotification(anotherRecipientId);

  const updated = await archiveNotification(recipientId, notification._id);

  assert.equal(updated, null);

  const unchanged = await Notification.findById(notification._id);
  assert.equal(unchanged?.archivedAt, null);
});

test('archives all active recipient notifications', async () => {
  await createNotification(recipientId);
  await createNotification(recipientId);
  await createNotification(recipientId, {
    archivedAt: new Date(),
  });
  await createNotification(anotherRecipientId);

  const result = await archiveAllNotifications(recipientId);

  assert.equal(result.modifiedCount, 2);

  const recipientNotifications = await Notification.countDocuments({
    recipientId,
    archivedAt: null,
  });

  assert.equal(recipientNotifications, 0);

  const otherUserNotifications = await Notification.countDocuments({
    recipientId: anotherRecipientId,
    archivedAt: null,
  });

  assert.equal(otherUserNotifications, 1);
});
