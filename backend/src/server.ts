import 'dotenv/config';

import app from './app.js';

import { connectDatabase } from './config/database.js';
import { validateEnvironment } from './config/environment.js';
import { initialiseRoleLimits } from './modules/users/services/role-limit.service.js';

// Connect to database, then start server
const startServer = async (): Promise<void> => {
  try {
    const config = validateEnvironment(process.env);

    await connectDatabase();
    await initialiseRoleLimits();

    app.listen(config.PORT, () => {
      console.log(`TRAT API running on port ${config.PORT}`);
    });
  } catch (error) {
    console.error('Application startup failed:', error);
    process.exit(1);
  }
};

void startServer();