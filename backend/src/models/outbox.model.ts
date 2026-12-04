// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import { pool } from '../db/postgres.js';

export const outboxModel = {
  /** Create an outbox entry. Should be called within the same transaction as the business change. */
  async create(client: any, input: {
    aggregateType: string;
    aggregateId: string;
    eventType: string;
    payload: Record<string, unknown>;
  }) {
    await client.query(
      `INSERT INTO outbox (id, aggregate_type, aggregate_id, event_type, payload, published, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, false, NOW(), NOW())`,
      [randomUUID(), input.aggregateType, input.aggregateId,
        input.eventType, JSON.stringify(input.payload)],
    );
  },

  /** Get unpublished outbox entries older than the given cutoff, ordered by creation. */
  async getUnpublished(limit = 50, olderThan = new Date(0)) {
    const result = await pool.query(
      `SELECT * FROM outbox
       WHERE published = false AND created_at < $1
       ORDER BY created_at ASC
       LIMIT $2`,
      [olderThan, limit],
    );
    return result.rows;
  },

  /** Mark an outbox entry as published. */
  async markPublished(id: string) {
    await pool.query(
      `UPDATE outbox SET published = true, published_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [id],
    );
  },

  /** Mark an outbox entry as failed with an error message, incrementing attempts. */
  async markFailed(id: string, error: string) {
    await pool.query(
      `UPDATE outbox
       SET attempts = attempts + 1,
           error = $2,
           updated_at = NOW()
       WHERE id = $1`,
      [id, error],
    );
  },

  /** Get outbox entries that have exceeded max attempts (dead letter). */
  async getDeadLetter(limit = 50) {
    const result = await pool.query(
      `SELECT * FROM outbox
       WHERE attempts >= max_attempts
       ORDER BY updated_at DESC
       LIMIT $1`,
      [limit],
    );
    return result.rows;
  },
};

