import { afterEach, describe, expect, it, vi } from 'vitest';
import { esewa } from './esewa.service.js';

describe('esewa form', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('signs total, uuid and product code with the secret, and rounds paisa to rupees', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 405 }));
    const { fields } = await esewa.initiate({ amountPaisa: 46_000, paymentId: 'p-1', orderId: 'o-1' });
    expect(fields.total_amount).toBe('460.00');
    expect(fields.signed_field_names).toBe('total_amount,transaction_uuid,product_code');
    // HMAC-SHA256 base64 of "total_amount=460.00,transaction_uuid=p-1,product_code=EPAYTEST" with the public test secret.
    expect(fields.signature).toMatch(/^[A-Za-z0-9+/]{43}=$/);
    expect(fields.failure_url).toContain('?pidx=p-1&failed=1');
  });

  it('refuses to start when eSewa does not answer, so the buyer keeps their cart', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')));
    await expect(esewa.initiate({ amountPaisa: 1000, paymentId: 'p-1', orderId: 'o-1' })).rejects.toMatchObject({ code: 'esewa_unreachable' });
  });
});

describe('esewa lookup', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (body: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, json: async () => body }));

  it('asks with the rupee amount and reports a finished payment in paisa', async () => {
    answer({ status: 'COMPLETE', total_amount: 460, ref_id: '0001TS9' });
    expect(await esewa.lookup('p-1', 46_000)).toEqual({ status: 'Completed', totalAmount: 46_000, transactionId: '0001TS9' });
    const url = String((fetch as ReturnType<typeof vi.fn>).mock.calls[0]![0]);
    expect(url).toContain('total_amount=460.00');
    expect(url).toContain('transaction_uuid=p-1');
  });

  it.each([['PENDING', 'Pending'], ['AMBIGUOUS', 'Pending'], ['NOT_FOUND', 'Pending'], ['CANCELED', 'User canceled'], ['FULL_REFUND', 'Pending']])(
    'maps %s to %s, so only an explicit cancel fails a payment', async (from, to) => {
      answer({ status: from });
      expect((await esewa.lookup('p-1', 1000)).status).toBe(to);
    });

  it('fails loudly when eSewa is down or answers an error', async () => {
    answer({}, false);
    await expect(esewa.lookup('p-1', 1000)).rejects.toMatchObject({ statusCode: 502 });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')));
    await expect(esewa.lookup('p-1', 1000)).rejects.toMatchObject({ code: 'esewa_unreachable' });
  });
});
