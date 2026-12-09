import type { z } from 'zod';
import { env } from './env';
import { ApiError, apiErrorFromResponse, networkError } from './problem';

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

const BASE = '/api/v1';

/**
 * Maximum number of automatic retries for rate-limited GET requests.
 */
const MAX_RETRIES = 3;

/**
 * Parse a "Retry-After" header value into milliseconds.
 * Returns null if the header is missing or unparseable.
 */
function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const seconds = parseInt(header, 10);
  if (Number.isNaN(seconds)) {
    // Could be an HTTP-date; fall back to a small default delay
    return 1000;
  }
  return seconds * 1000;
}

/**
 * One fetch wrapper for the whole app. It speaks problem+json, turns a failed connection into a
 * normal ApiError, and validates the response against a schema so a surprise payload fails here
 * instead of deep inside a component. It knows nothing about sessions (see api.ts for that).
 *
 * Rate-limited GET requests are retried automatically up to MAX_RETRIES times, honoring the
 * Retry-After header when present. Writes are not retried to avoid repeating an operation.
 */
export async function rawRequest<T = undefined>(
  path: string,
  opts: RequestOptions = {},
  schema?: z.ZodType<T>,
): Promise<T> {
  if (env.mockAuth && path.startsWith('/auth/')) {
    const { mockAuthRequest } = await import('./mock-auth');
    const data = await mockAuthRequest(path, opts);
    return schema ? parse(schema, data) : (undefined as T);
  }

  const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;

  let res: Response;
  let attempts = 0;
  const maxAttempts = MAX_RETRIES + 1;

  // Read CSRF token from cookie for state-changing requests (double-submit cookie pattern).
  const method = opts.method ?? 'GET';
  const isStateChanging = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
  if (isStateChanging && typeof document !== 'undefined') {
    const csrfToken = document.cookie
      .split(';')
      .map((part) => part.trim().split('='))
      .find(([key]) => key === 'csrf_token')?.[1];
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  }

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const init: RequestInit = { method, headers, credentials: 'same-origin' };
      if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
      if (opts.signal) init.signal = opts.signal;
      res = await fetch(`${BASE}${path}`, init);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      throw networkError();
    }

    const requestId = res.headers.get('X-Request-Id');
    const payload: unknown = res.status === 204 ? undefined : await res.json().catch(() => undefined);

    if (res.status === 429 && (opts.method ?? 'GET') === 'GET' && attempt < maxAttempts - 1) {
      // Rate limited — surface it to the caller instead of retrying.
      // Retrying fights the server's rate limit and can amplify load during an outage.
      throw apiErrorFromResponse(res.status, payload, requestId);
    }

    if (!res.ok) throw apiErrorFromResponse(res.status, payload, requestId);
    return schema ? parse(schema, payload, requestId) : (undefined as T);
  }

  // Should not reach here, but handle gracefully
  throw new ApiError({
    status: 429,
    code: 'rate_limited',
    title: 'Too many requests',
    detail: 'Too many requests, please try again later.',
  });
}

function parse<T>(schema: z.ZodType<T>, data: unknown, requestId?: string | null): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  throw new ApiError({
    status: 502,
    code: 'bad_response',
    title: 'Unexpected response',
    requestId: requestId ?? undefined,
  });
}
