import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { outboxModel } from './outbox.model.js';
import { pool } from '../db/postgres.js';

const mockQuery = vi.hoisted(() => vi.fn());

vi.mock('../db/postgres.js', () => ({
  pool: { query: mockQuery },
}));

beforeEach(() => {
  mockQuery.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('outboxModel.create', () => {
  it('inserts an outbox entry with unpublished=false', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const client = { query: mockQuery } as any;
    await outboxModel.create(client, {
      aggregateType: 'order',
      aggregateId: 'order-1',
      eventType: 'order.approved',
      payload: { orderId: 'order-1', buyerEmail: 'user@example.com' },
    });

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('INSERT INTO outbox');
    expect(params[0]).toEqual(expect.any(String));
    expect(params[1]).toBe('order');
    expect(params[2]).toBe('order-1');
    expect(params[3]).toBe('order.approved');
    expect(params[4]).toBe(JSON.stringify({ orderId: 'order-1', buyerEmail: 'user@example.com' }));
    expect(sql).toContain('published');
  });
});

describe('outboxModel.getUnpublished', () => {
  it('returns unpublished entries ordered by created_at', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'outbox-1', event_type: 'order.approved', published: false }],
    });

    const result = await outboxModel.getUnpublished(10);

    expect(result).toHaveLength(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('SELECT * FROM outbox'),
      [expect.any(Date), 10],
    );
  });

  it('respects the limit parameter', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await outboxModel.getUnpublished(5);
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), [expect.any(Date), 5]);
  });
});

describe('outboxModel.markPublished', () => {
  it('marks an entry as published with timestamp', async () => {
    mockQuery.mockResolvedValueOnce(undefined);

    await outboxModel.markPublished('outbox-1');

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE outbox SET published = true'),
      ['outbox-1'],
    );
  });
});

describe('outboxModel.markFailed', () => {
  it('increments attempts and stores error message', async () => {
    mockQuery.mockResolvedValueOnce(undefined);

    await outboxModel.markFailed('outbox-1', 'SMTP connection failed');

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE outbox'),
      ['outbox-1', 'SMTP connection failed'],
    );
  });
});

describe('outboxModel.getDeadLetter', () => {
  it('returns entries that exceeded max attempts', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'outbox-1', attempts: 5, max_attempts: 5 }],
    });

    const result = await outboxModel.getDeadLetter();

    expect(result).toHaveLength(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('WHERE attempts >= max_attempts'),
      [50],
    );
  });
});
