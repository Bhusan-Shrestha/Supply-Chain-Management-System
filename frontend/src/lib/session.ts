import {
  loginResponseSchema,
  sessionResponseSchema,
  type SessionResponse,
  type SessionUser,
  type TwoFactorLoginChallengeResponse,
} from '@scms/schemas';
import { ApiError } from './problem';
import { rawRequest } from './http';

export type AuthState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; user: SessionUser; token: string; expiresAt: number };

type Request = typeof rawRequest;
export type LoginResult = { status: 'authenticated' } | TwoFactorLoginChallengeResponse;

const REFRESH_MARGIN_MS = 60_000;
const MIN_WAIT_MS = 5_000;
const RETRY_AFTER_FAILURE_MS = 15_000;

/**
 * Holds the signed-in session. The access token lives in memory only (never localStorage), so
 * a script injected into the page cannot read it from storage. A page reload restores the
 * session from the httpOnly refresh cookie. Refreshing is shared: ten requests that all get a
 * 401 at once cause one refresh call, not ten.
 */
export function createSessionManager(request: Request = rawRequest) {
  let state: AuthState = { status: 'loading' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inflight: Promise<string | null> | null = null;
  const listeners = new Set<() => void>();

  function set(next: AuthState): void {
    state = next;
    clearTimeout(timer);
    if (next.status === 'authenticated') {
      const wait = Math.max(MIN_WAIT_MS, next.expiresAt - Date.now() - REFRESH_MARGIN_MS);
      timer = setTimeout(() => void manager.refresh(), wait);
    }
    listeners.forEach((l) => l());
  }

  function apply(res: SessionResponse): string {
    set({
      status: 'authenticated',
      user: res.user,
      token: res.accessToken,
      expiresAt: Date.parse(res.expiresAt),
    });
    return res.accessToken;
  }

  const manager = {
    getState: (): AuthState => state,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    getToken: (): string | null => (state.status === 'authenticated' ? state.token : null),

    /** Called once when the app starts: restores the session from the refresh cookie if there is one. */
    async bootstrap(): Promise<void> {
      if (state.status === 'loading') await manager.refresh();
    },

    /** Resolves to the new access token, or null when the session is over. */
    refresh(): Promise<string | null> {
      inflight ??= request('/auth/refresh', { method: 'POST', body: {} }, sessionResponseSchema)
        .then(apply)
        .catch((err: unknown) => {
          const temporary = err instanceof ApiError && (err.status === 0 || err.status >= 500);
          if (state.status === 'authenticated' && state.expiresAt > Date.now()) {
            // Keep a session established by login while an overlapping refresh settles.
            clearTimeout(timer);
            if (temporary) timer = setTimeout(() => void manager.refresh(), RETRY_AFTER_FAILURE_MS);
            return state.token;
          }
          set({ status: 'anonymous' });
          return null;
        })
        .finally(() => {
          inflight = null;
        });
      return inflight;
    },

    async login(email: string, password: string, rememberMe = false): Promise<LoginResult> {
      const response = await request(
        '/auth/login',
        { method: 'POST', body: { email, password, rememberMe } },
        loginResponseSchema,
      );
      if ('status' in response) return response;
      apply(response);
      return { status: 'authenticated' };
    },

    async verifyTwoFactorLogin(challenge: string, token: string): Promise<void> {
      apply(
        await request(
          '/auth/2fa-verify',
          { method: 'POST', body: { challenge, token } },
          sessionResponseSchema,
        ),
      );
    },

    async logout(): Promise<void> {
      const token = manager.getToken();
      try {
        await request('/auth/logout', { method: 'POST', body: {}, token });
      } catch {
        // Signing out always works locally, even when the server cannot be reached.
      }
      set({ status: 'anonymous' });
    },
  };

  return manager;
}

export const sessions = createSessionManager();
