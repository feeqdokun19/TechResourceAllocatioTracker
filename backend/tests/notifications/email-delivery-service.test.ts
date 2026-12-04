import test, { before, beforeEach, after } from 'node:test';

import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import EmailOutbox, {
  EmailOutboxStatus,
} from '../../src/modules/notifications/models/email-outbox.model.js';

import { NotificationEventType } from '../../src/modules/notifications/models/notification.model.js';

import {
  claimNextEmail,
  processNextEmail,
  recoverExhaustedEmails,
  getEmailContent,
  workerId,
} from '../../src/modules/notifications/services/email-delivery.service.js';

import type { EmailTransport } from '../../src/modules/notifications/services/email-delivery.service.js';

const TEST_DATABASE = 'tech_resource_tracker_test';

const userId = new mongoose.Types.ObjectId();

const createEmail = async (overrides: Record<string, unknown> = {}) => {
  return EmailOutbox.create({
    userId,
    recipientEmail: 'developer@example.test',
    eventType: NotificationEventType.TASK_ASSIGNMENT_CREATED,
    subject: 'New task assigned',
    template: 'task-assignment',
    payload: {
      text: 'You have been assigned a task.',
    },
    idempotencyKey: new mongoose.Types.ObjectId().toString(),
    ...overrides,
  });
};

const createTransport = (
  sendMail: EmailTransport['sendMail'],
): EmailTransport => ({
  sendMail,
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

  await EmailOutbox.init();
});

beforeEach(async () => {
  await EmailOutbox.deleteMany({});
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('successfully delivers an email and marks it as SENT', async () => {
  const email = await createEmail();

  let sentMessage: Record<string, unknown> | undefined;

  const transport = createTransport(async (message) => {
    sentMessage = message;
    return { messageId: 'mock-message-001' };
  });

  const processed = await processNextEmail(
    transport,
    'TRAT <noreply@example.test>',
  );

  assert.equal(processed, true);
  assert.ok(sentMessage);
  assert.equal(sentMessage.to, 'developer@example.test');
  assert.equal(sentMessage.subject, 'New task assigned');
  assert.equal(sentMessage.text, 'You have been assigned a task.');

  const updated = await EmailOutbox.findById(email._id);

  assert.equal(updated?.status, EmailOutboxStatus.SENT);
  assert.equal(updated?.retryCount, 1);
  assert.equal(updated?.providerMessageId, 'mock-message-001');
  assert.ok(updated?.sentAt);
  assert.equal(updated?.lockedAt, null);
  assert.equal(updated?.lockedBy, null);
});

test('schedules a retry when email delivery fails', async () => {
  const email = await createEmail();

  const transport = createTransport(async () => {
    throw new Error('Temporary SMTP failure');
  });

  const processed = await processNextEmail(
    transport,
    'TRAT <noreply@example.test>',
  );

  assert.equal(processed, true);

  const updated = await EmailOutbox.findById(email._id);

  assert.equal(updated?.status, EmailOutboxStatus.PENDING);
  assert.equal(updated?.retryCount, 1);
  assert.equal(updated?.lastError, 'Temporary SMTP failure');
  assert.ok(updated?.nextAttemptAt);
  assert.ok(updated!.nextAttemptAt.getTime() > Date.now());
  assert.equal(updated?.lockedAt, null);
  assert.equal(updated?.lockedBy, null);
});

test('marks an email FAILED after its maximum delivery attempts', async () => {
  const email = await createEmail({
    maxAttempts: 1,
  });

  const transport = createTransport(async () => {
    throw new Error('Permanent SMTP failure');
  });

  const processed = await processNextEmail(
    transport,
    'TRAT <noreply@example.test>',
  );

  assert.equal(processed, true);

  const updated = await EmailOutbox.findById(email._id);

  assert.equal(updated?.status, EmailOutboxStatus.FAILED);
  assert.equal(updated?.retryCount, 1);
  assert.equal(updated?.lastError, 'Permanent SMTP failure');
  assert.equal(updated?.lockedAt, null);
  assert.equal(updated?.lockedBy, null);
});

test('recovers pending emails that have exhausted their attempts', async () => {
  const email = await createEmail({
    retryCount: 5,
    maxAttempts: 5,
  });

  await recoverExhaustedEmails();

  const updated = await EmailOutbox.findById(email._id);

  assert.equal(updated?.status, EmailOutboxStatus.FAILED);
  assert.equal(
    updated?.lastError,
    'Maximum delivery attempts reached before worker recovery.',
  );
});

test('recovers expired processing locks when attempts are exhausted', async () => {
  const email = await createEmail({
    status: EmailOutboxStatus.PROCESSING,
    retryCount: 5,
    maxAttempts: 5,
    lockedAt: new Date(Date.now() - 10 * 60 * 1_000),
    lockedBy: workerId,
  });

  await recoverExhaustedEmails();

  const updated = await EmailOutbox.findById(email._id);

  assert.equal(updated?.status, EmailOutboxStatus.FAILED);
  assert.equal(updated?.lockedAt, null);
  assert.equal(updated?.lockedBy, null);
});

test('does not claim an email before its scheduled retry time', async () => {
  await createEmail({
    nextAttemptAt: new Date(Date.now() + 60_000),
  });

  let sendAttempts = 0;

  const transport = createTransport(async () => {
    sendAttempts += 1;
    return { messageId: 'unexpected-message' };
  });

  const processed = await processNextEmail(
    transport,
    'TRAT <noreply@example.test>',
  );

  assert.equal(processed, false);
  assert.equal(sendAttempts, 0);
});

test('concurrent workers claim different emails with unique tokens', async () => {
  await createEmail();
  await createEmail();

  const [firstClaim, secondClaim] = await Promise.all([
    claimNextEmail(),
    claimNextEmail(),
  ]);

  assert.ok(firstClaim);
  assert.ok(secondClaim);
  assert.notEqual(
    firstClaim.email._id.toString(),
    secondClaim.email._id.toString(),
  );
  assert.notEqual(firstClaim.claimToken, secondClaim.claimToken);
});

test('a stale claim cannot overwrite a newer delivery result', async () => {
  const email = await createEmail({ maxAttempts: 3 });

  let signalFirstSendStarted!: () => void;
  let completeFirstSend!: (result: { messageId: string }) => void;

  const firstSendStarted = new Promise<void>((resolve) => {
    signalFirstSendStarted = resolve;
  });

  const firstSendResult = new Promise<{ messageId: string }>((resolve) => {
    completeFirstSend = resolve;
  });

  const firstTransport = createTransport(async () => {
    signalFirstSendStarted();
    return firstSendResult;
  });

  const firstProcess = processNextEmail(
    firstTransport,
    'TRAT <noreply@example.test>',
  );

  await firstSendStarted;

  await EmailOutbox.updateOne(
    { _id: email._id },
    { $set: { lockedAt: new Date(Date.now() - 6 * 60 * 1_000) } },
  );

  const secondTransport = createTransport(async () => ({
    messageId: 'newer-claim-message',
  }));

  await processNextEmail(secondTransport, 'TRAT <noreply@example.test>');

  completeFirstSend({ messageId: 'stale-claim-message' });
  await firstProcess;

  const updated = await EmailOutbox.findById(email._id);

  assert.equal(updated?.status, EmailOutboxStatus.SENT);
  assert.equal(updated?.providerMessageId, 'newer-claim-message');
});
