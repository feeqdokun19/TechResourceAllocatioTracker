import 'dotenv/config';

import mongoose from 'mongoose';
import { connectDatabase } from '../src/config/database.js';

const testDatabase = async (): Promise<void> => {
  try {
    await connectDatabase();

    const collection = mongoose.connection.collection('connectionchecks');

    const testRecord = {
      testName: 'TRAT MongoDB integration test',
      createdAt: new Date(),
    };

    // Write a test record
    const insertResult = await collection.insertOne(testRecord);

    console.log('WRITE TEST:', insertResult.acknowledged ? 'PASSED' : 'FAILED');

    // Read the test record
    const savedRecord = await collection.findOne({
      _id: insertResult.insertedId,
    });

    console.log('READ TEST:', savedRecord ? 'PASSED' : 'FAILED');

    // Delete the temporary test record
    const deleteResult = await collection.deleteOne({
      _id: insertResult.insertedId,
    });

    console.log(
      'CLEANUP TEST:',
      deleteResult.deletedCount === 1 ? 'PASSED' : 'FAILED',
    );

    if (!savedRecord || deleteResult.deletedCount !== 1) {
      throw new Error('One or more database tests failed');
    }

    console.log('All MongoDB integration tests passed.');
  } catch (error) {
    console.error('Database verification failed:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

void testDatabase();
