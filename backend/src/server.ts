import 'dotenv/config';
import { startServer } from './app.js';
import { initializeDatabase } from './db/bootstrap.js';
import { logger } from './utils/logger.js';

async function main() {
  await initializeDatabase();
  await startServer();
}

main().catch((err) => {
  logger.fatal({ event: 'server.startup_failed', error: String(err) }, 'Failed to start server');
  process.exit(1);
});
