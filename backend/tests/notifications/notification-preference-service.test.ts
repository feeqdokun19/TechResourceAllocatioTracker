import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import NotificationPreference from '../../src/modules/notifications/models/notification-preference.model.js';
import { NotificationCategory } from '../../src/modules/notifications/models/notification.model.js';
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../../src/modules/notifications/services/notification-preference.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';
const TEST_URI = process.env.TRAT_TEST_MONGODB_URI;

before(async () => {
  if (!TEST_URI) {
    throw new Error('TRAT_TEST_MONGODB_URI is required');
  }

  const parsedUri = new URL(TEST_URI);

  assert.equal(parsedUri.pathname.replace('/', ''), TEST_DATABASE);
  assert.equal(parsedUri.searchParams.get('replicaSet'), 'rs0');

  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  await NotificationPreference.init();
});

beforeEach(async () => {
  await NotificationPreference.deleteMany({});
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('creates default preferences with all categories enabled', async () => {
  const userId = new mongoose.Types.ObjectId();

  const preferences = await getNotificationPreferences(userId);

  for (const category of Object.values(NotificationCategory)) {
    assert.equal(preferences.inApp[category], true);
    assert.equal(preferences.email[category], true);
  }

  assert.equal(await NotificationPreference.countDocuments({ userId }), 1);
});

test('returns existing preferences without resetting user choices', async () => {
  const userId = new mongoose.Types.ObjectId();

  await updateNotificationPreferences(userId, {
    inApp: {
      [NotificationCategory.TASKS]: false,
    },
  });

  const preferences = await getNotificationPreferences(userId);

  assert.equal(preferences.inApp[NotificationCategory.TASKS], false);
  assert.equal(preferences.inApp[NotificationCategory.PROJECTS], true);
  assert.equal(preferences.email[NotificationCategory.TASKS], true);
});

test('updates one in-app category without changing other categories', async () => {
  const userId = new mongoose.Types.ObjectId();

  const preferences = await updateNotificationPreferences(userId, {
    inApp: {
      [NotificationCategory.PROJECTS]: false,
    },
  });

  assert.equal(preferences.inApp[NotificationCategory.PROJECTS], false);
  assert.equal(preferences.inApp[NotificationCategory.TASKS], true);
  assert.equal(preferences.inApp[NotificationCategory.SKILLS], true);

  assert.equal(preferences.email[NotificationCategory.PROJECTS], true);
  assert.equal(preferences.email[NotificationCategory.TASKS], true);
});

test('updates email preferences independently of in-app preferences', async () => {
  const userId = new mongoose.Types.ObjectId();

  const preferences = await updateNotificationPreferences(userId, {
    email: {
      [NotificationCategory.RESOURCE_ALLOCATIONS]: false,
    },
  });

  assert.equal(
    preferences.email[NotificationCategory.RESOURCE_ALLOCATIONS],
    false,
  );

  assert.equal(
    preferences.inApp[NotificationCategory.RESOURCE_ALLOCATIONS],
    true,
  );

  assert.equal(preferences.email[NotificationCategory.PROJECTS], true);
});

test('supports partial updates across both notification channels', async () => {
  const userId = new mongoose.Types.ObjectId();

  const preferences = await updateNotificationPreferences(userId, {
    inApp: {
      [NotificationCategory.TASKS]: false,
    },
    email: {
      [NotificationCategory.SKILLS]: false,
    },
  });

  assert.equal(preferences.inApp[NotificationCategory.TASKS], false);
  assert.equal(preferences.email[NotificationCategory.SKILLS], false);

  assert.equal(preferences.inApp[NotificationCategory.SKILLS], true);
  assert.equal(preferences.email[NotificationCategory.TASKS], true);
});

test('preserves concurrent partial updates to different categories', async () => {
  const userId = new mongoose.Types.ObjectId();

  await getNotificationPreferences(userId);

  await Promise.all([
    updateNotificationPreferences(userId, {
      inApp: {
        [NotificationCategory.PROJECTS]: false,
      },
    }),
    updateNotificationPreferences(userId, {
      inApp: {
        [NotificationCategory.TASKS]: false,
      },
    }),
  ]);

  const preferences = await getNotificationPreferences(userId);

  assert.equal(preferences.inApp[NotificationCategory.PROJECTS], false);
  assert.equal(preferences.inApp[NotificationCategory.TASKS], false);
  assert.equal(preferences.inApp[NotificationCategory.SKILLS], true);
});

test('rejects an update with no preference changes', async () => {
  const userId = new mongoose.Types.ObjectId();

  await assert.rejects(
    updateNotificationPreferences(userId, {}),
    /At least one notification preference must be provided/,
  );
});
