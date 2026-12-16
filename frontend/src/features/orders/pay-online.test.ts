import { afterEach, describe, expect, it, vi } from 'vitest';

const post = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ api: { post } }));
import { esewaId, payOnline } from './pay-online';

afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ''; post.mockReset(); });

describe('payOnline', () => {
  it('sends the buyer to a Khalti link and runs the cleanup first', async () => {
    post.mockResolvedValue({ paymentUrl: 'https://pay.test/k' });
    const assign = vi.fn();
    vi.stubGlobal('location', { assign });
    const order: string[] = [];
    await payOnline('o1', 'full', 'khalti', async () => { order.push('cleanup'); });
    expect(post.mock.calls[0]![0]).toBe('/orders/o1/pay');
    expect(post.mock.calls[0]![1]).toEqual({ kind: 'full', gateway: 'khalti' });
    expect(order).toEqual(['cleanup']);
    expect(assign).toHaveBeenCalledWith('https://pay.test/k');
    vi.unstubAllGlobals();
  });

  it('posts a hidden form to eSewa with every signed field', async () => {
    post.mockResolvedValue({ formUrl: 'https://esewa.test/form', fields: { total_amount: '460.00', signature: 'sig=' } });
    const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => undefined);
    await payOnline('o1', 'advance', 'esewa');
    const form = document.querySelector('form')!;
    expect(form.method).toBe('post');
    expect(form.action).toBe('https://esewa.test/form');
    expect([...form.querySelectorAll('input')].map((i) => [i.name, i.value])).toEqual([['total_amount', '460.00'], ['signature', 'sig=']]);
    expect(submit).toHaveBeenCalledOnce();
  });

  it('does not clean up or leave when the server refuses', async () => {
    post.mockImplementation(() => Promise.reject(new Error('no')));
    const cleanup = vi.fn();
    const err = await payOnline('o1', 'full', 'esewa', cleanup).catch((e) => e); expect((err as Error).message).toBe('no');
    expect(cleanup).not.toHaveBeenCalled();
  });
});

describe('esewaId', () => {
  it('reads the reference from eSewa\'s data parameter', () => {
    expect(esewaId(btoa(JSON.stringify({ transaction_uuid: 'abc-1', status: 'COMPLETE' })))).toBe('abc-1');
  });
  it('gives null for nothing, junk, or a payload without a reference', () => {
    expect(esewaId(null)).toBeNull();
    expect(esewaId('%%%')).toBeNull();
    expect(esewaId(btoa('{}'))).toBeNull();
  });
});
