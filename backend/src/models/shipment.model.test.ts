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
    expect(mockQuery.mock.calls[0][1]).toEqual(['shipment-1', 'order-1', 'org-1', 'user-1']);
  });

  it('only advances a shipment when both its owner and current state match', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const result = await shipmentModel.dispatchShipment(
      'shipment-1', 'TRACK-1', 'org-1', 'user-1',
    );

    expect(result).toBeNull();
    expect(mockQuery.mock.calls[0][0]).toContain("s.status = 'assigned'");
    expect(mockQuery.mock.calls[0][0]).toContain('o.buyer_organization_id = $3');
    expect(mockQuery.mock.calls[0][1]).toEqual(['TRACK-1', 'shipment-1', 'org-1', 'user-1']);
  });

  it('records payment only for an order the caller is allowed to pay', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'payment-1' }] });

    await shipmentModel.recordPayment(
      'payment-1', 'order-1', 'org-1', 'user-1', '10.00', 'FULL',
    );

    expect(mockQuery.mock.calls[0][0]).toContain('o.buyer_organization_id = $3');
    expect(mockQuery.mock.calls[0][0]).toContain('COALESCE($3::uuid, o.organization_id), $5, $6');
    expect(mockQuery.mock.calls[0][1]).toEqual([
      'payment-1', 'order-1', 'org-1', 'user-1', '10.00', 'FULL',
    ]);
  });
});

describe('shipmentModel.listPaymentProofs', () => {
  it('scopes proof results to the organization and supplied search', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await shipmentModel.listPaymentProofs('org-1', false, 'ORD-1');

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('o.seller_organization_id = $2'),
      [false, 'org-1', '%ORD-1%', null],
    );
  });

  it('does not expose proofs to a non-organization user without a submitted proof', async () => {
    const result = await shipmentModel.listPaymentProofs(null, false);

    expect(result).toEqual([]);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('shipmentModel.verifyPaymentProof', () => {
  it('stores the reason while matching both the order and proof IDs', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'proof-1' }] });

    const result = await shipmentModel.verifyPaymentProof(
      'order-1',
      'proof-1',
      false,
      'Unreadable',
      'user-1',
      'org-1',
      false,
    );

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('o.seller_organization_id = $6'),
      [false, 'Unreadable', 'user-1', 'proof-1', 'order-1', 'org-1', false],
    );
    expect(result).toEqual({ id: 'proof-1', verified: false, verifyReason: 'Unreadable' });
  });
});

describe('shipmentModel.submitPaymentProof', () => {
  it('inserts a proof only for the authenticated buyer or order creator', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'proof-1' }] });

    await shipmentModel.submitPaymentProof('proof-1', 'order-1', 'org-1', 'user-1', 'file.jpg', 'QR');

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('o.buyer_organization_id = $3'),
      ['proof-1', 'order-1', 'org-1', 'user-1', 'file.jpg', 'QR'],
    );
    expect(mockQuery.mock.calls[0][0]).toContain('o.created_by = $4');
  });
});
