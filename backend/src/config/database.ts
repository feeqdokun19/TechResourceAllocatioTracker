import mongoose from 'mongoose';

export const connectDatabase = async (): Promise<void> => {
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    throw new Error('MONGODB_URI is not defined in environment variables');
  }

  try {
    await mongoose.connect(mongoUri);

    console.log(
      `MongoDB connected successfully: ${mongoose.connection.name}`,
    );
  } catch (error) {
    console.error('MongoDB connection failed:', error);
    throw error;
  }
};
