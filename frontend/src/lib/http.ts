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
 * One fetch wrapper for the whole app. It speaks problem+json, turns a failed connection into a
 * normal ApiError, and validates the response against a schema so a surprise payload fails here
 * instead of deep inside a component. It knows nothing about sessions (see api.ts for that).
 *
 * Writes are not retried to avoid repeating an operation. Rate-limited responses are surfaced
 * to the caller rather than retried client-side, since retrying fights the server's rate limit.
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

  try {
    const init: RequestInit = { method, headers, credentials: 'same-origin' };
    if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
    if (opts.signal) init.signal = opts.signal;
    const res = await fetch(`${BASE}${path}`, init);

    const requestId = res.headers.get('X-Request-Id');

    let payload: unknown;
    let jsonParseFailed = false;
    if (res.status === 204) {
      payload = undefined;
    } else {
      try {
        payload = await res.json();
      } catch {
        // The body is not valid JSON (for example an HTML error page from a failed proxy).
        // That is a network/service problem, not a schema mismatch.
        jsonParseFailed = true;
        payload = undefined;
      }
    }

    if (!res.ok) throw apiErrorFromResponse(res.status, payload, requestId);

    // If the body wasn't valid JSON at all, the server sent something this app cannot parse.
    // Surface it as a service problem rather than a schema mismatch (bad_response).
    if (jsonParseFailed) {
      throw networkError();
    }

    return schema ? parse(schema, payload, requestId) : (undefined as T);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    if (err instanceof ApiError) throw err;
    throw networkError();
  }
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
