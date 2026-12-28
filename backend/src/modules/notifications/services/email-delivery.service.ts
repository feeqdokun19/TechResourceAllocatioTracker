import { randomUUID } from 'node:crypto';
import os from 'node:os';

import EmailOutbox, {
  EmailOutboxStatus,
} from '../models/email-outbox.model.js';

const LOCK_TIMEOUT_MS = 5 * 60 * 1_000;
const MAX_BACKOFF_MS = 60 * 60 * 1_000;

export const workerId = `${os.hostname()}-${process.pid}`;

export interface EmailTransport {
  sendMail: (message: {
    from: string;
    to: string;
    subject: string;
    text: string;
    html?: string;
  }) => Promise<{ messageId: string }>;
}

export const recoverExhaustedEmails = async (): Promise<void> => {
  const expiredLock = new Date(Date.now() - LOCK_TIMEOUT_MS);

  await EmailOutbox.updateMany(
    {
      $or: [
        { status: EmailOutboxStatus.PENDING },
        {
          status: EmailOutboxStatus.PROCESSING,
          lockedAt: { $lte: expiredLock },
        },
      ],
      $expr: {
        $gte: ['$retryCount', '$maxAttempts'],
      },
    },
    {
      $set: {
        status: EmailOutboxStatus.FAILED,
        lastError: 'Maximum delivery attempts reached before worker recovery.',
      },
      $unset: {
        lockedAt: 1,
        lockedBy: 1,
      },
    },
  );
};

export const claimNextEmail = async () => {
  const now = new Date();
  const expiredLock = new Date(now.getTime() - LOCK_TIMEOUT_MS);

  const claimToken = randomUUID();

  const email = await EmailOutbox.findOneAndUpdate(
    {
      $or: [
        {
          status: EmailOutboxStatus.PENDING,
          nextAttemptAt: { $lte: now },
        },
        {
          status: EmailOutboxStatus.PROCESSING,
          lockedAt: { $lte: expiredLock },
        },
      ],
      $expr: {
        $lt: ['$retryCount', '$maxAttempts'],
      },
    },
    {
      $set: {
        status: EmailOutboxStatus.PROCESSING,
        lockedAt: now,
        lockedBy: claimToken,
      },
      $inc: { retryCount: 1 },
    },
    {
      returnDocument: 'after',
      sort: { createdAt: 1 },
    },
  ).lean();

  return email ? { email, claimToken } : null;
};

export const getEmailContent = (
  payload: unknown,
  template: string,
): { text: string; html?: string } => {
  const data =
    payload && typeof payload === 'object'
      ? (payload as Record<string, unknown>)
      : {};

  const text =
    typeof data.text === 'string'
      ? data.text
      : typeof data.message === 'string'
        ? data.message
        : `Notification: ${template}\n${JSON.stringify(data, null, 2)}`;

  const html = typeof data.html === 'string' ? data.html : undefined;

  return html ? { text, html } : { text };
};

export const processNextEmail = async (
  transporter: EmailTransport,
  from: string,
): Promise<boolean> => {
  await recoverExhaustedEmails();

  const claim = await claimNextEmail();

  if (!claim) {
    return false;
  }

  const { email, claimToken } = claim;

  try {
    const content = getEmailContent(email.payload, email.template);

    const result = await transporter.sendMail({
      from,
      to: email.recipientEmail,
      subject: email.subject,
      ...content,
    });

    const deliveryUpdate = await EmailOutbox.updateOne(
      {
        _id: email._id,
        status: EmailOutboxStatus.PROCESSING,
        lockedBy: claimToken,
      },
      {
        $set: {
          status: EmailOutboxStatus.SENT,
          sentAt: new Date(),
          providerMessageId: result.messageId,
          ...(email.template === 'PASSWORD_RESET' ? { payload: {} } : {}),
        },
        $unset: {
          lockedAt: 1,
          lockedBy: 1,
          lastError: 1,
        },
      },
    );

    if (deliveryUpdate.matchedCount === 1) {
      console.info(`Email delivered: ${email._id}`);
    } else {
      console.warn(
        `Email delivery completed, but claim ownership was lost: ${email._id}`,
      );
    }
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown email delivery error';

    const attemptsRemaining = email.retryCount < email.maxAttempts;

    const backoffMs = Math.min(
      MAX_BACKOFF_MS,
      30_000 * 2 ** Math.max(0, email.retryCount - 1),
    );

    await EmailOutbox.updateOne(
      {
        _id: email._id,
        status: EmailOutboxStatus.PROCESSING,
        lockedBy: claimToken,
      },
      {
        $set: {
          status: attemptsRemaining
            ? EmailOutboxStatus.PENDING
            : EmailOutboxStatus.FAILED,
          nextAttemptAt: new Date(Date.now() + backoffMs),
          lastError: errorMessage.slice(0, 2_000),
        },
        $unset: {
          lockedAt: 1,
          lockedBy: 1,
        },
      },
    );

    console.error(
      `Email delivery failed: ${email._id}. ${
        attemptsRemaining ? 'Retry scheduled.' : 'Maximum attempts reached.'
      }`,
      errorMessage,
    );
  }

  return true;
};
