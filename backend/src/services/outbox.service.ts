// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { emailJobModel } from '../models/emailJob.model.js';
import { outboxModel } from '../models/outbox.model.js';
import { logger } from '../utils/logger.js';

/**
 * Outbox processor: polls the PostgreSQL outbox for unpublished entries and
 * creates corresponding email jobs in MongoDB. This provides reliable
 * post-commit event publishing without a message broker (RabbitMQ optional
 * per ADR-008).
 *
 * The processor is designed to be called periodically (e.g., via cron or a
 * setInterval loop). Each call processes a batch of unpublished entries.
 */
export const outboxProcessor = {
  /** Process all unpublished outbox entries up to the given limit.
   * Returns the number of entries processed. */
  async process(limit = 50): Promise<number> {
    const now = new Date();
    const entries = await outboxModel.getUnpublished(limit, now);

    if (entries.length === 0) return 0;

    let processed = 0;

    for (const entry of entries) {
      try {
        const payload = typeof entry.payload === 'string' ? JSON.parse(entry.payload) : entry.payload;

        // Create an email job if the event has an associated email job type
        if (payload.emailJobType && payload.buyerEmail) {
          await emailJobModel.createJob(
            payload.emailJobType as 'order_confirmation' | 'order_rejected' | 'order_shipped' | 'order_delivered' | 'order_cancelled',
            payload.buyerEmail,
            {
              orderNumber: payload.orderNumber,
              total: payload.total ?? '0.00',
              reason: payload.reason ?? undefined,
            },
            {
              organizationId: payload.organizationId ?? undefined,
              userId: undefined,
            },
          );
        }

        // Mark the outbox entry as published
        await outboxModel.markPublished(entry.id);
        processed++;

        logger.debug({
          event: 'outbox.published',
          outboxId: entry.id,
          aggregateType: entry.aggregate_type,
          aggregateId: entry.aggregate_id,
          eventType: entry.event_type,
        }, 'Outbox entry published');
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        await outboxModel.markFailed(entry.id, errorMessage);

        logger.warn({
          event: 'outbox.failed',
          outboxId: entry.id,
          error: errorMessage,
        }, 'Outbox entry processing failed');
      }
    }

    return processed;
  },
};

