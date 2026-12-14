import { pageOf } from '@/components/pager';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { uuidv7, type SessionResponse } from '@scms/schemas';
import { api } from './api';
import { formatNpr, initials } from './format';
import { describePermission } from './labels';
import { visibleNav } from './nav-config';
import { ApiError, apiErrorFromResponse } from './problem';
import { rawRequest } from './http';
import { safeNextPath } from './safe-next';
import { createSessionManager } from './session';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

const session = (
  over: Partial<SessionResponse['user']> = {},
  expiresInMs = 15 * 60_000,
): SessionResponse => ({
  accessToken: `token-${Math.random().toString(36).slice(2)}-xxxxxxxxxxxxxxxx`,
  expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
  user: {
    id: uuidv7(),
    name: 'Sita Sharma',
    email: 'sita@example.com',
    phone: null,
    kind: 'retailer',
    organization: null,
    permissions: ['order.view'],
    ...over,
  },
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('problem details', () => {
  it('reads code, field errors and the request id from a problem response', () => {
    const err = apiErrorFromResponse(
      400,
      {
        code: 'validation_failed',
        title: 'The request is not valid',
        correlationId: 'req-1',
        errors: [{ path: 'body.email', message: 'Bad email' }, { nope: 1 }],
      },
      null,
    );
    expect(err).toMatchObject({ status: 400, code: 'validation_failed', requestId: 'req-1' });
    expect(err.fieldErrors()).toEqual({ email: 'Bad email' });
  });
  it('also maps field errors the API reports without the body prefix', () => {
    const err = apiErrorFromResponse(
      400,
      {
        code: 'validation_failed',
        errors: [
          { path: 'phone', message: 'Enter your phone number' },
          { path: 'query.limit', message: 'Too big' },
        ],
      },
      null,
    );
    expect(err.fieldErrors()).toEqual({ phone: 'Enter your phone number' });
  });
  it('never shows raw server text for server faults', () => {
    const err = apiErrorFromResponse(
      500,
      { code: 'internal_error', title: 'select * from users', detail: 'stack trace' },
      'hdr-id',
    );
    expect(err.userMessage).not.toMatch(/select|stack/);
    expect(err.requestId).toBe('hdr-id');
  });
  it('maps known codes to plain language', () => {
    expect(apiErrorFromResponse(401, { code: 'invalid_credentials' }, null).userMessage).toMatch(
      /email or password/,
    );
    expect(apiErrorFromResponse(403, { code: 'organization_pending' }, null).userMessage).toMatch(
      /waiting for approval/,
    );
  });
});

describe('rawRequest', () => {
  it('sends JSON and the bearer token, and validates the response', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json({ ok: true })));
    vi.stubGlobal('fetch', fetchMock);
    const { z } = await import('zod');
    const out = await rawRequest(
      '/things',
      { method: 'POST', body: { a: 1 }, token: 'abc' },
      z.object({ ok: z.boolean() }),
    );
    expect(out).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/things');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer abc');
    expect(init.body).toBe('{"a":1}');
  });
  it('turns a failed connection into a network ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await expect(rawRequest('/x')).rejects.toMatchObject({ status: 0, code: 'network_error' });
  });
  it('does not retry a rate-limited POST', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(json({ code: 'rate_limited' }, 429, { 'Retry-After': '0' })),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      rawRequest('/auth/login', { method: 'POST', body: { email: 'x' } }),
    ).rejects.toMatchObject({
      status: 429,
      code: 'rate_limited',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('retries a read that hits a waking server, but never a write', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }))
      .mockResolvedValue(json({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    const { z } = await import('zod');
    await expect(rawRequest('/x', {}, z.object({ ok: z.boolean() }))).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockReset().mockResolvedValue(new Response('', { status: 502 }));
    await expect(rawRequest('/x', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('rejects a response that does not match the schema', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json({ ok: 'yes' }))),
    );
    const { z } = await import('zod');
    await expect(rawRequest('/x', {}, z.object({ ok: z.boolean() }))).rejects.toMatchObject({
      code: 'bad_response',
    });
  });
});

describe('session manager', () => {
  it('restores a session from the refresh cookie', async () => {
    const res = session();
    const manager = createSessionManager(vi.fn(() => Promise.resolve(res)) as never);
    expect(manager.getState().status).toBe('loading');
    await manager.bootstrap();
    expect(manager.getState()).toMatchObject({ status: 'authenticated', token: res.accessToken });
  });
  it('ends up anonymous when there is no valid refresh cookie', async () => {
    const manager = createSessionManager(
      vi.fn(() => Promise.reject(new ApiError({ status: 401, code: 'unauthorized', title: 'x' }))),
    );
    await manager.bootstrap();
    expect(manager.getState().status).toBe('anonymous');
  });
  it('shares one refresh between simultaneous callers', async () => {
    const request = vi.fn(() => new Promise((r) => setTimeout(() => r(session()), 10)));
    const manager = createSessionManager(request as never);
    const [a, b, c] = await Promise.all([manager.refresh(), manager.refresh(), manager.refresh()]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(b).toBe(c);
  });
  it('does not let a failed bootstrap refresh overwrite a concurrent login', async () => {
    let rejectRefresh!: (error: ApiError) => void;
    const request = vi.fn((path: string) => {
      if (path === '/auth/refresh') {
        return new Promise((_, reject) => {
          rejectRefresh = reject;
        });
      }
      return Promise.resolve(session());
    });
    const manager = createSessionManager(request as never);
    const bootstrap = manager.bootstrap();
    await manager.login('platform@scms.test', 'Demo-Pass-123!');
    rejectRefresh(new ApiError({ status: 401, code: 'unauthorized', title: 'x' }));
    await bootstrap;
    expect(manager.getState().status).toBe('authenticated');
  });
  it('keeps the session through a temporary outage while the token is still valid', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(session({}, 10 * 60_000))
      .mockRejectedValueOnce(new ApiError({ status: 0, code: 'network_error', title: 'x' }));
    const manager = createSessionManager(request as never);
    await manager.login('a@b.com', 'pw');
    const token = manager.getToken();
    expect(await manager.refresh()).toBe(token);
    expect(manager.getState().status).toBe('authenticated');
  });
  it('signs out locally even when the server cannot be reached', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(session())
      .mockRejectedValueOnce(new Error('offline'));
    const manager = createSessionManager(request as never);
    await manager.login('a@b.com', 'pw');
    await manager.logout();
    expect(manager.getState().status).toBe('anonymous');
    expect(manager.getToken()).toBeNull();
  });
});

describe('api with an expiring token', () => {
  it('refreshes once on a 401 and retries the call with the new token', async () => {
    const first = session();
    const second = session();
    const seen: Array<string | null> = [];
    const fetchMock = vi.fn((url: string, init: RequestInit) => {
      const auth = (init.headers as Record<string, string>)['Authorization'] ?? null;
      if (url.endsWith('/auth/refresh')) return Promise.resolve(json(second));
      if (url.endsWith('/auth/login')) return Promise.resolve(json(first));
      seen.push(auth);
      return Promise.resolve(
        auth === `Bearer ${second.accessToken}`
          ? json({ ok: true })
          : json({ code: 'unauthorized', title: 'x' }, 401),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const { sessions } = await import('./session');
    await sessions.login('a@b.com', 'pw');
    const { z } = await import('zod');
    const out = await api.get('/orders', z.object({ ok: z.boolean() }));
    expect(out).toEqual({ ok: true });
    expect(seen).toEqual([`Bearer ${first.accessToken}`, `Bearer ${second.accessToken}`]);
  });
});

describe('navigation by permission', () => {
  const user = (
    kind: SessionResponse['user']['kind'],
    perms: SessionResponse['user']['permissions'],
    org: SessionResponse['user']['organization'] = null,
  ) => session({ kind, permissions: perms, organization: org }).user;
  const labels = (u: ReturnType<typeof user>) =>
    visibleNav(u).flatMap((g) => g.items.map((i) => i.label));
  const org = (type: 'manufacturer' | 'wholesaler' | 'retailer') => ({ id: uuidv7(), name: 'X', type });

  it('shows a user with only cart permissions the dashboard and account, nothing from trade menus', () => {
    const items = labels(
      user('retailer', ['order.view', 'address.manage', 'return.view'], org('retailer')),
    );
    expect(items).not.toContain('Products');
    expect(items).not.toContain('Organizations');
    expect(items).toContain('Dashboard');
    expect(items).toContain('Account');
  });
  it('limits retailers to what they hold, and shows Production to manufacturers only', () => {
    const member = labels(user('retailer', ['product.view', 'order.view'], org('retailer')));
    expect(member).toContain('Orders');
    expect(member).not.toContain('Products');
    expect(member).not.toContain('People');
    expect(member).not.toContain('Production');
    const maker = labels(user('manufacturer', ['production.view'], org('manufacturer')));
    expect(maker).toContain('Production');
  });
  it('always offers the dashboard and the account page, and marks unbuilt screens as soon', () => {
    const groups = visibleNav(user('retailer', []));
    const flat = groups.flatMap((g) => g.items);
    expect(flat.map((i) => i.label)).toEqual(['Dashboard', 'Chat', 'Account']);
    const all = visibleNav(user('retailer', ['order.view'], org('retailer'))).flatMap(
      (g) => g.items,
    );
    expect(all.find((i) => i.id === 'orders')).toMatchObject({ href: '/orders' });
  });
  it('gives retailers no catalog screens even though they may read products', () => {
    const ids = (type: 'retailer' | 'wholesaler') =>
      visibleNav(user(type, ['product.view'], org(type))).flatMap((g) => g.items.map((i) => i.id));
    for (const id of ['products', 'categories', 'batches', 'price-tiers']) {
      expect(ids('retailer')).not.toContain(id);
      expect(ids('wholesaler')).toContain(id);
    }
  });
});

describe('small helpers', () => {
  it('accepts only paths inside the app for the post-login redirect', () => {
    expect(safeNextPath('/orders?page=2')).toBe('/orders?page=2');
    for (const bad of [
      'https://evil.example',
      '//evil.example',
      '/\\evil',
      'javascript:alert(1)',
      '/login',
      '/register/organization',
      null,
      '',
      'orders',
    ]) {
      expect(safeNextPath(bad), String(bad)).toBe('/dashboard');
    }
  });
  it('writes permissions as plain sentences', () => {
    expect(describePermission('order.approve')).toBe('Approve orders');
    expect(describePermission('stock.adjust')).toBe('Adjust stock');
    expect(describePermission('order.approve')).toBe('Approve orders');
    expect(describePermission('org.update')).toBe('Edit the organization');
  });
  it('formats rupees with lakh grouping and names with initials', () => {
    expect(formatNpr('1234567.5')).toBe('Rs 12,34,567.50');
    expect(formatNpr('100000.00')).toBe('Rs 1,00,000');
    expect(formatNpr(460)).toBe('Rs 460');
    expect(formatNpr('abc')).toBe('');
    expect(initials('Sita Kumari Sharma')).toBe('SS');
    expect(initials('  bhushan ')).toBe('B');
  });
});

describe('pageOf', () => {
  it('slices and clamps the page', () => {
    const items = Array.from({ length: 23 }, (_, i) => i);
    expect(pageOf(items, 3, 10)).toEqual({ rows: [20, 21, 22], page: 3, pages: 3 });
    expect(pageOf(items.slice(0, 4), 3, 10).page).toBe(1);
    expect(pageOf([], 1, 10)).toEqual({ rows: [], page: 1, pages: 1 });
  });
});
