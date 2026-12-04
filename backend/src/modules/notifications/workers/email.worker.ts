import 'dotenv/config';
import mongoose from 'mongoose';

import { connectDatabase } from '../../../config/database.js';
import { createEmailTransport } from '../../../config/email.js';

import {
  processNextEmail,
  workerId,
} from '../services/email-delivery.service.js';

const POLL_INTERVAL_MS = 5_000;

let isShuttingDown = false;

const sleep = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const startWorker = async (): Promise<void> => {
  await connectDatabase();

  const { transporter, from } = createEmailTransport();

  console.info(`TRAT email worker started: ${workerId}`);

  while (!isShuttingDown) {
    try {
      const processed = await processNextEmail(transporter, from);

      if (!processed) {
        await sleep(POLL_INTERVAL_MS);
      }
    } catch (error) {
      console.error('Email worker encountered an error:', error);
      await sleep(POLL_INTERVAL_MS);
    }
  }

  transporter.close();
  await mongoose.disconnect();

  console.info('TRAT email worker stopped.');
};

const shutdown = (): void => {
  if (isShuttingDown) return;

  console.info('Email worker shutdown requested.');
  isShuttingDown = true;
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

void startWorker().catch(async (error: unknown) => {
  console.error('Email worker startup failed:', error);
  await mongoose.disconnect();
  process.exitCode = 1;
});
