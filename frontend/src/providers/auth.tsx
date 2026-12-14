'use client';

import type { Permission, SessionUser } from '@scms/schemas';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { sessions, type AuthState } from '@/lib/session';

type Manager = typeof sessions;

interface AuthContextValue {
  state: AuthState;
  login: Manager['login'];
  loginWithGoogle: Manager['loginWithGoogle'];
  logout: Manager['logout'];
  refresh: Manager['refresh'];
}

const AuthContext = createContext<AuthContextValue | null>(null);
const LOADING: AuthState = { status: 'loading' };

export function AuthProvider({
  children,
  manager = sessions,
}: {
  children: ReactNode;
  manager?: Manager;
}) {
  const state = useSyncExternalStore(
    (listener) => manager.subscribe(listener),
    () => manager.getState(),
    () => LOADING,
  );

  useEffect(() => {
    void manager.bootstrap();
  }, [manager]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      login: (email, password, rememberMe) => manager.login(email, password, rememberMe),
      loginWithGoogle: (credential, rememberMe) => manager.loginWithGoogle(credential, rememberMe),
      logout: () => manager.logout(),
      refresh: () => manager.refresh(),
    }),
    [state, manager],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** The signed-in user. Only call this below the sign-in guard. */
export function useUser(): SessionUser {
  const { state } = useAuth();
  if (state.status !== 'authenticated') throw new Error('useUser needs a signed-in user');
  return state.user;
}

/** For showing or hiding parts of a screen. Services enforce permissions on their own. */
export function useCan(...anyOf: Permission[]): boolean {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return false;
  return anyOf.some((p) => state.user.permissions.includes(p));
}
