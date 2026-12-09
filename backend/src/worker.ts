// Background worker for the SCMS monolith.
// Processes pending outbox entries and creates email jobs reliably.
// Intended to be run as a separate process (e.g., via cron, systemd timer,
// or container sidecar) from the same codebase as the backend.
// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call no-restricted-properties

import { outboxProcessor } from './services/outbox.service.js';
import { logger } from './utils/logger.js';

const POLL_INTERVAL_MS = Number(process.env.OUTBOX_POLL_INTERVAL_MS ?? '10000'); // eslint-disable-line no-restricted-properties
const BATCH_SIZE = Number(process.env.OUTBOX_BATCH_SIZE ?? '50'); // eslint-disable-line no-restricted-properties

let running = false;

export async function processOutboxOnce(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const processed = await outboxProcessor.process(BATCH_SIZE);
    if (processed > 0) {
      logger.info({ event: 'worker.outbox_processed', count: processed }, 'Outbox entries processed');
    }
  } catch (err) {
    logger.error({ event: 'worker.outbox_error', error: String(err) }, 'Outbox processing failed');
  } finally {
    running = false;
  }
}

export async function startWorker(): Promise<void> {
  logger.info({ event: 'worker.started', pollIntervalMs: POLL_INTERVAL_MS, batchSize: BATCH_SIZE }, 'SCMS background worker started');

  // Process immediately on start
  await processOutboxOnce();

  // Then poll at the configured interval
  setInterval(() => {
    void processOutboxOnce();
  }, POLL_INTERVAL_MS);

  // Graceful shutdown: let in-flight batch finish, then exit.
  process.on('SIGTERM', () => {
    void (async () => {
      logger.info({ event: 'worker.shutdown' }, 'SIGTERM received, shutting down worker');
      const deadline = Date.now() + 30_000;
      while (running && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      process.exit(0);
    })();
  });
}

// Auto-start if run directly
if (process.argv[1]?.endsWith('worker.ts') || process.argv[1]?.endsWith('worker.js')) {
  void startWorker();
}
