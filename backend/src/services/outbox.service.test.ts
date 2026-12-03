import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { outboxProcessor } from './outbox.service.js';

// Use vi.hoisted so mock objects exist before vi.mock factories are hoisted.
const mockGetUnpublished = vi.hoisted(() => vi.fn());
const mockMarkPublished = vi.hoisted(() => vi.fn());
const mockMarkFailed = vi.hoisted(() => vi.fn());

vi.mock('../models/outbox.model.js', () => ({
  outboxModel: {
    getUnpublished: mockGetUnpublished,
    markPublished: mockMarkPublished,
    markFailed: mockMarkFailed,
  },
}));

const mockCreateJob = vi.hoisted(() => vi.fn());
const mockGetMongo = vi.hoisted(() => vi.fn());

vi.mock('../models/emailJob.model.js', () => ({
  emailJobModel: {
    createJob: mockCreateJob,
  },
}));

vi.mock('../db/mongo.js', () => ({
  getMongo: mockGetMongo,
}));

const mockLogger = vi.hoisted(() => ({
  debug: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));

vi.mock('../utils/logger.js', () => ({
  logger: mockLogger,
}));

const db = {
  collection: vi.fn(() => ({
    insertOne: vi.fn(),
  })),
};

beforeEach(() => {
  vi.clearAllMocks();
  mockGetMongo.mockReturnValue(db);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('outboxProcessor.process', () => {
  it('processes unpublished outbox entries and creates email jobs', async () => {
    const entry = {
      id: 'outbox-1',
      aggregate_type: 'order',
      aggregate_id: 'order-1',
      event_type: 'order.approved',
      payload: JSON.stringify({
        orderId: 'order-1',
        orderNumber: 'ORD-ABC123',
        buyerEmail: 'buyer@example.com',
        buyerName: 'Buyer User',
        organizationId: 'org-1',
        emailJobType: 'order_confirmation',
      }),
    };

    mockGetUnpublished.mockResolvedValueOnce([entry]);
    mockCreateJob.mockResolvedValueOnce({ id: 'emailjob-1' });
    mockMarkPublished.mockResolvedValueOnce(undefined);

    const processed = await outboxProcessor.process(10);

    expect(processed).toBe(1);
    expect(mockGetUnpublished).toHaveBeenCalledWith(10, expect.any(Date));
    expect(mockCreateJob).toHaveBeenCalledWith(
      'order_confirmation',
      'buyer@example.com',
      {
        orderNumber: 'ORD-ABC123',
        total: '0.00',
        reason: undefined,
      },
      expect.objectContaining({ organizationId: 'org-1' }),
    );
    expect(mockMarkPublished).toHaveBeenCalledWith('outbox-1');
  });

  it('returns 0 when no unpublished entries exist', async () => {
    mockGetUnpublished.mockResolvedValueOnce([]);

    const processed = await outboxProcessor.process(10);

    expect(processed).toBe(0);
    expect(mockCreateJob).not.toHaveBeenCalled();
    expect(mockMarkPublished).not.toHaveBeenCalled();
  });

  it('marks entry as failed when email job creation throws', async () => {
    const entry = {
      id: 'outbox-2',
      aggregate_type: 'order',
      aggregate_id: 'order-2',
      event_type: 'order.approved',
      payload: JSON.stringify({
        orderId: 'order-2',
        orderNumber: 'ORD-XYZ789',
        buyerEmail: 'buyer2@example.com',
        emailJobType: 'order_confirmation',
      }),
    };

    mockGetUnpublished.mockResolvedValueOnce([entry]);
    mockCreateJob.mockRejectedValueOnce(new Error('MongoDB connection error'));
    mockMarkFailed.mockResolvedValueOnce(undefined);

    const processed = await outboxProcessor.process(10);

    expect(processed).toBe(0);
    expect(mockMarkFailed).toHaveBeenCalledWith('outbox-2', 'MongoDB connection error');
    expect(mockMarkPublished).not.toHaveBeenCalled();
  });

  it('handles entries without email job type (no email created)', async () => {
    const entry = {
      id: 'outbox-3',
      aggregate_type: 'order',
      aggregate_id: 'order-3',
      event_type: 'order.processing',
      payload: JSON.stringify({
        orderId: 'order-3',
        orderNumber: 'ORD-NO-EMAIL',
        buyerEmail: null,
        emailJobType: null,
      }),
    };

    mockGetUnpublished.mockResolvedValueOnce([entry]);
    mockMarkPublished.mockResolvedValueOnce(undefined);

    const processed = await outboxProcessor.process(10);

    expect(processed).toBe(1);
    expect(mockCreateJob).not.toHaveBeenCalled();
    expect(mockMarkPublished).toHaveBeenCalledWith('outbox-3');
  });

  it('handles payload as object (not JSON string)', async () => {
    const entry = {
      id: 'outbox-4',
      aggregate_type: 'order',
      aggregate_id: 'order-4',
      event_type: 'order.shipped',
      payload: {
        orderId: 'order-4',
        orderNumber: 'ORD-OBJ-PAYLOAD',
        buyerEmail: 'buyer4@example.com',
        emailJobType: 'order_shipped',
      },
    };

    mockGetUnpublished.mockResolvedValueOnce([entry]);
    mockCreateJob.mockResolvedValueOnce({ id: 'emailjob-4' });
    mockMarkPublished.mockResolvedValueOnce(undefined);

    await outboxProcessor.process(10);

    expect(mockCreateJob).toHaveBeenCalledWith(
      'order_shipped',
      'buyer4@example.com',
      expect.objectContaining({ orderNumber: 'ORD-OBJ-PAYLOAD' }),
      expect.any(Object),
    );
  });
});
