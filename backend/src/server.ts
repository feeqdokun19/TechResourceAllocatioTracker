import 'dotenv/config';

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { connectDatabase } from './config/database.js';
import authRoutes from './modules/auth/routes/auth.routes.js';
import devRoutes from './modules/dev/routes/dev.routes.js';
import departmentRoutes from './modules/departments/routes/department.routes.js';


const app = express();

const PORT = Number(process.env.PORT ?? 5050);

// Security and request middleware
app.use(helmet());

app.use(cookieParser());

app.use(
  cors({
    origin: process.env.CLIENT_URL ?? 'http://localhost:5173',
    credentials: true,
  }),
);

app.use(express.json({ limit: '1mb' }));

app.use('/api/v1/auth', authRoutes);

app.use('/api/v1/departments', departmentRoutes);

// Development-only routes. Never mounted in production.
if (process.env.NODE_ENV === 'development') {
  app.use('/api/v1/dev', devRoutes);
}

// API health check
app.get('/api/v1/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Tech Resource & Allocation Tracker API is running',
    timestamp: new Date().toISOString(),
  });
});

// Connect to database, then start server
const startServer = async (): Promise<void> => {
  try {
    await connectDatabase();

    app.listen(PORT, () => {
      console.log(`TRAT API running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Application startup failed:', error);
    process.exit(1);
  }
};

void startServer();
