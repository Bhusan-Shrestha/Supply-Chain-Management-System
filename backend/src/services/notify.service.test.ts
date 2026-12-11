import { describe, expect, it } from 'vitest';
import { orderStatusNote } from './notify.service.js';

describe('orderStatusNote', () => {
  it('names the order and tells the other side what happens next', () => {
    expect(orderStatusNote('Approved', 'ORD-000001', null)?.title).toBe('Order ORD-000001 accepted');
    expect(orderStatusNote('Shipped', 'ORD-000001', null)?.message).toMatch(/Confirm receipt/);
  });
  it('adds the reason when there is one', () => {
    expect(orderStatusNote('Rejected', 'ORD-000002', 'Out of stock')?.message).toContain('Out of stock');
  });
  it('says nothing for a status that needs no message', () => {
    expect(orderStatusNote('Unknown', 'ORD-000003', null)).toBeNull();
  });
});
