import 'dotenv/config';

import app from './app.js';

import { connectDatabase } from './config/database.js';
import { initialiseRoleLimits } from './modules/users/services/role-limit.service.js';

const PORT = Number(process.env.PORT ?? 5050);

// Connect to database, then start server
const startServer = async (): Promise<void> => {
  try {
    await connectDatabase();
    await initialiseRoleLimits();

    app.listen(PORT, () => {
      console.log(`TRAT API running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Application startup failed:', error);
    process.exit(1);
  }
};

void startServer();