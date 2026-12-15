import 'dotenv/config';
import { startServer } from './app.js';
import { initializeDatabase } from './db/bootstrap.js';
import { logger } from './utils/logger.js';
import { orderModel } from './models/order.model.js';

async function main() {
  await initializeDatabase();
  await startServer();
  // Unfinished online checkouts must not hold stock and credit forever.
  const sweep = () => orderModel.expireUnpaidOrders().then(
    (n) => { if (n) logger.info({ event: 'order.expired', count: n }, 'Cancelled unpaid orders'); },
    (err: unknown) => logger.warn({ event: 'order.expire_failed', error: String(err) }, 'Unpaid-order sweep failed'),
  );
  void sweep();
  setInterval(() => void sweep(), 10 * 60_000).unref();
}

main().catch((err) => {
  logger.fatal({ event: 'server.startup_failed', error: String(err) }, 'Failed to start server');
  process.exit(1);
});
