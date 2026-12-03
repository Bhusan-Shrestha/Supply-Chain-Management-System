import {
  CUSTOMER_PERMISSIONS,
  ORG_PERMISSIONS,
  PLATFORM_PERMISSIONS,
  uuidv7,
  type Permission,
  type SessionResponse,
  type SessionUser,
} from '@scms/schemas';
import { MOCK_ACCOUNTS, MOCK_PASSWORD } from './mock-accounts';
import { ApiError } from './problem';
import type { RequestOptions } from './http';

/**
 * Stands in for auth-service until it exists, so the screens can be explored without a backend.
 * It only fakes who is signed in. It never fakes business data (orders, stock, prices).
 * Only /auth/* calls come here, and a production build refuses to enable it (see env.ts).
 */

const SESSION_KEY = 'scms-mock-session';
const REMEMBER_KEY = 'scms-mock-remember';

const ids = Object.fromEntries(MOCK_ACCOUNTS.map((a) => [a.email, uuidv7()]));
const org = (name: string, type: 'manufacturer' | 'wholesaler' | 'retailer') => ({
  id: uuidv7(),
  name,
  type,
});
const orgs = {
  manufacturer: org('Himalayan Foods Pvt. Ltd.', 'manufacturer'),
  wholesaler: org('Kathmandu Wholesale Hub', 'wholesaler'),
  retailer: org('Valley Retail Mart', 'retailer'),
};

const MEMBER_PERMISSIONS: Permission[] = [
  'product.view',
  'inventory.view',
  'order.view',
  'order.create',
  'order.receive',
  'payment.view',
  'chat.use',
  'dashboard.view',
];

const users: Record<string, SessionUser> = {
  'platform@scms.test': {
    id: ids['platform@scms.test']!,
    name: 'Anita Gurung',
    email: 'platform@scms.test',
    kind: 'platform_admin',
    organization: null,
    permissions: [...PLATFORM_PERMISSIONS],
  },
  'manufacturer@scms.test': {
    id: ids['manufacturer@scms.test']!,
    name: 'Binod Thapa',
    email: 'manufacturer@scms.test',
    kind: 'org_admin',
    organization: orgs.manufacturer,
    permissions: [...ORG_PERMISSIONS],
  },
  'wholesaler@scms.test': {
    id: ids['wholesaler@scms.test']!,
    name: 'Rajesh Maharjan',
    email: 'wholesaler@scms.test',
    kind: 'org_admin',
    organization: orgs.wholesaler,
    permissions: [...ORG_PERMISSIONS],
  },
  'retailer@scms.test': {
    id: ids['retailer@scms.test']!,
    name: 'Sunita Karki',
    email: 'retailer@scms.test',
    kind: 'member',
    organization: orgs.retailer,
    permissions: MEMBER_PERMISSIONS,
  },
  'customer@scms.test': {
    id: ids['customer@scms.test']!,
    name: 'Sita Sharma',
    email: 'customer@scms.test',
    kind: 'customer',
    organization: null,
    permissions: [...CUSTOMER_PERMISSIONS],
  },
};

function sessionFor(email: string): SessionResponse {
  const user = users[email];
  if (!user)
    throw new ApiError({ status: 401, code: 'unauthorized', title: 'Authentication required' });
  const expires = Date.now() + 15 * 60_000;
  return {
    accessToken: `mock.${btoa(email)}.${uuidv7().replaceAll('-', '')}`,
    expiresAt: new Date(expires).toISOString(),
    user,
  };
}

export async function mockAuthRequest(path: string, opts: RequestOptions): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 350)); // so loading states are visible
  if (path === '/auth/login') {
    const { email, password, rememberMe } = (opts.body ?? {}) as {
      email?: string;
      password?: string;
      rememberMe?: boolean;
    };
    const known = typeof email === 'string' && email in users;
    if (!known || password !== MOCK_PASSWORD) {
      throw new ApiError({
        status: 401,
        code: 'invalid_credentials',
        title: 'Invalid credentials',
      });
    }
    const store = rememberMe ? window.localStorage : window.sessionStorage;
    window.localStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
    store.setItem(SESSION_KEY, email);
    window.localStorage.setItem(REMEMBER_KEY, rememberMe ? 'true' : 'false');
    return sessionFor(email);
  }
  if (path === '/auth/refresh') {
    const email =
      window.localStorage.getItem(SESSION_KEY) ?? window.sessionStorage.getItem(SESSION_KEY);
    if (!email)
      throw new ApiError({ status: 401, code: 'unauthorized', title: 'Authentication required' });
    return sessionFor(email);
  }
  if (path === '/auth/logout') {
    window.localStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem(REMEMBER_KEY);
    return undefined;
  }
  throw new ApiError({ status: 404, code: 'not_found', title: 'Not found' });
}
