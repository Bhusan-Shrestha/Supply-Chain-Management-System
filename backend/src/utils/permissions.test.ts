import { describe, expect, it } from 'vitest';
import { ORGANIZATION_PERMISSIONS, permissionsForOrgType } from './permissions.js';

describe('permissions by organization type', () => {
  const all = [...ORGANIZATION_PERMISSIONS];

  it('leaves a manufacturer with everything', () => {
    expect(permissionsForOrgType('manufacturer', all)).toEqual(all);
  });

  it('takes production away from wholesalers but keeps selling', () => {
    const got = permissionsForOrgType('wholesaler', all);
    expect(got).not.toContain('production.run');
    expect(got).toContain('order.approve');
  });

  it('lets retailers buy, receive and adjust stock but never sell', () => {
    const got = permissionsForOrgType('retailer', all);
    expect(got).toEqual(expect.arrayContaining(['product.create', 'product.update', 'product.delete']));
    for (const denied of ['batch.manage', 'order.approve', 'shipment.dispatch', 'return.decide']) {
      expect(got).not.toContain(denied);
    }
    for (const kept of ['order.create', 'order.receive', 'shipment.deliver', 'stock.adjust', 'return.request']) {
      expect(got).toContain(kept);
    }
  });
});
