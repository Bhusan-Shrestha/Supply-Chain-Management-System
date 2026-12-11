import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shipmentModel } from './shipment.model.js';

const mockQuery = vi.hoisted(() => vi.fn());

vi.mock('../db/postgres.js', () => ({
  pool: { query: mockQuery },
}));

beforeEach(() => {
  mockQuery.mockReset();
});

describe('shipmentModel access scope', () => {
  it('limits shipment listings to the caller parties or creator', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await shipmentModel.listShipments('org-1', 'user-1', false);

    expect(mockQuery.mock.calls[0][0]).toContain('o.seller_organization_id = $1');
    expect(mockQuery.mock.calls[0][0]).toContain('o.created_by = $2');
    expect(mockQuery.mock.calls[0][1]).toEqual(['org-1', 'user-1', false]);
  });

  it('does not create a shipment for an order outside the caller scope', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const result = await shipmentModel.createShipment('shipment-1', 'order-1', 'org-1', 'user-1');

    expect(result).toBeNull();
    expect(mockQuery.mock.calls[0][0]).toContain("o.status = 'Processing'");
    expect(mockQuery.mock.calls[0][0]).toContain('o.seller_organization_id = $3');
    expect(mockQuery.mock.calls[0][1]).toEqual(['shipment-1', 'order-1', 'org-1']);
  });

  it('only advances a shipment when both its owner and current state match', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const result = await shipmentModel.dispatchShipment(
      'shipment-1', 'TRACK-1', 'org-1', 'user-1',
    );

    expect(result).toBeNull();
    expect(mockQuery.mock.calls[0][0]).toContain("s.status = 'assigned'");
    // Only the seller may dispatch.
    expect(mockQuery.mock.calls[0][0]).toContain('o.seller_organization_id = $3');
    expect(mockQuery.mock.calls[0][0]).not.toContain('buyer_organization_id');
    expect(mockQuery.mock.calls[0][1]).toEqual(['TRACK-1', 'shipment-1', 'org-1']);
  });
});
