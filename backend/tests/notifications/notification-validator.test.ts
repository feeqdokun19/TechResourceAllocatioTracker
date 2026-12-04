import test from 'node:test';
import assert from 'node:assert/strict';

import { updateNotificationPreferencesSchema } from '../../src/modules/notifications/validators/notification.validator.js';

test('accepts a valid in-app category preference update', () => {
  const result = updateNotificationPreferencesSchema.safeParse({
    inApp: {
      TASKS: false,
    },
  });

  assert.equal(result.success, true);
});

test('accepts a valid email category preference update', () => {
  const result = updateNotificationPreferencesSchema.safeParse({
    email: {
      PROJECTS: false,
    },
  });

  assert.equal(result.success, true);
});

test('accepts updates to both notification channels', () => {
  const result = updateNotificationPreferencesSchema.safeParse({
    inApp: {
      TASKS: false,
    },
    email: {
      SKILLS: true,
    },
  });

  assert.equal(result.success, true);
});

test('rejects an empty preference update', () => {
  const result = updateNotificationPreferencesSchema.safeParse({});

  assert.equal(result.success, false);
});

test('rejects empty in-app and email preference objects', () => {
  const result = updateNotificationPreferencesSchema.safeParse({
    inApp: {},
    email: {},
  });

  assert.equal(result.success, false);
});

test('rejects unknown notification categories', () => {
  const result = updateNotificationPreferencesSchema.safeParse({
    inApp: {
      UNKNOWN: false,
    },
  });

  assert.equal(result.success, false);
});

test('rejects unknown notification channels', () => {
  const result = updateNotificationPreferencesSchema.safeParse({
    push: {
      TASKS: true,
    },
  });

  assert.equal(result.success, false);
});

test('rejects non-boolean preference values', () => {
  const result = updateNotificationPreferencesSchema.safeParse({
    email: {
      TASKS: 'false',
    },
  });

  assert.equal(result.success, false);
});
