import type { z } from 'zod';
import { rawRequest, type RequestOptions } from './http';
import { ApiError } from './problem';
import { sessions } from './session';

type Options = Omit<RequestOptions, 'token' | 'method'>;

/**
 * Calls the API as the signed-in user. A 401 triggers one session refresh and one retry, so a
 * token that expires mid-use is invisible to the person. A second 401 is passed on.
 */
async function authed<T>(
  method: NonNullable<RequestOptions['method']>,
  path: string,
  opts: Options,
  schema?: z.ZodType<T>,
): Promise<T> {
  try {
    return await rawRequest(path, { ...opts, method, token: sessions.getToken() }, schema);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      const fresh = await sessions.refresh();
      if (fresh) return rawRequest(path, { ...opts, method, token: fresh }, schema);
    }
    throw err;
  }
}

export const api = {
  get: <T>(path: string, schema: z.ZodType<T>, opts: Options = {}) =>
    authed('GET', path, opts, schema),
  post: <T = undefined>(path: string, body: unknown, schema?: z.ZodType<T>, opts: Options = {}) =>
    authed('POST', path, { ...opts, body }, schema),
  put: <T = undefined>(path: string, body: unknown, schema?: z.ZodType<T>, opts: Options = {}) =>
    authed('PUT', path, { ...opts, body }, schema),
  patch: <T = undefined>(path: string, body: unknown, schema?: z.ZodType<T>, opts: Options = {}) =>
    authed('PATCH', path, { ...opts, body }, schema),
  delete: <T = undefined>(path: string, schema?: z.ZodType<T>, opts: Options = {}) =>
    authed('DELETE', path, opts, schema),
};

/** For endpoints that need no sign-in (registration, reference lists). */
export const publicApi = {
  get: <T>(path: string, schema: z.ZodType<T>, opts: Options = {}) =>
    rawRequest(path, { ...opts, method: 'GET' }, schema),
  post: <T = undefined>(path: string, body: unknown, schema?: z.ZodType<T>, opts: Options = {}) =>
    rawRequest(path, { ...opts, method: 'POST', body }, schema),
};

/** Downloads a file from an authenticated endpoint and hands it to the browser as a save. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const fetchWithToken = (token: string | null) =>
    fetch(`/api/v1${path}`, {
      credentials: 'same-origin',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  let res = await fetchWithToken(sessions.getToken());
  if (res.status === 401) {
    const fresh = await sessions.refresh();
    if (fresh) res = await fetchWithToken(fresh);
  }
  if (!res.ok) {
    throw new ApiError({ status: res.status, code: 'request_failed', title: 'The file could not be downloaded' });
  }
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
