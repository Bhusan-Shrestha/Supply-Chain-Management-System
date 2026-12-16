import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from './proxy';

describe('content security policy', () => {
  it('lets the browser post the eSewa payment form', () => {
    const csp = proxy(new NextRequest('http://localhost/cart')).headers.get('Content-Security-Policy');
    expect(csp).toMatch(/form-action 'self' https:\/\/rc-epay\.esewa\.com\.np https:\/\/epay\.esewa\.com\.np;/);
  });
});
