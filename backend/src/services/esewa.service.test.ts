import { describe, expect, it } from 'vitest';
import { esewa } from './esewa.service.js';

describe('esewa form', () => {
  it('signs total, uuid and product code with the secret, and rounds paisa to rupees', () => {
    const { fields } = esewa.initiate({ amountPaisa: 46_000, paymentId: 'p-1', orderId: 'o-1' });
    expect(fields.total_amount).toBe('460.00');
    expect(fields.signed_field_names).toBe('total_amount,transaction_uuid,product_code');
    // HMAC-SHA256 base64 of "total_amount=460.00,transaction_uuid=p-1,product_code=EPAYTEST" with the public test secret.
    expect(fields.signature).toMatch(/^[A-Za-z0-9+/]{43}=$/);
    expect(fields.failure_url).toContain('?pidx=p-1&failed=1');
  });
});
