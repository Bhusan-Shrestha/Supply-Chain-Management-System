import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { uuidv7 } from '@scms/schemas';
import { PasswordRequirements, passwordChecks } from '@/components/ui/password-input';
import { ApiError } from '@/lib/problem';
import { createSessionManager } from '@/lib/session';
import { AuthProvider } from '@/providers/auth';
import { LoginForm } from './login-form';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => '/login',
}));

const okSession = () => ({
  accessToken: 'a'.repeat(40),
  expiresAt: new Date(Date.now() + 900_000).toISOString(),
  user: {
    id: uuidv7(),
    name: 'Sita Sharma',
    email: 'sita@example.com',
    kind: 'org_admin',
    organization: { id: uuidv7(), name: 'Test Org', type: 'retailer' },
    permissions: ['order.view'],
  },
});

/** A fake API: the refresh cookie is never there (so the visitor starts signed out), the rest is up to the test. */
function renderLogin(
  handler: (path: string, opts?: unknown) => Promise<unknown> = () => Promise.resolve(undefined),
) {
  const request = vi.fn((path: string, opts?: unknown, _schema?: unknown) =>
    path === '/auth/refresh'
      ? Promise.reject(new ApiError({ status: 401, code: 'unauthorized', title: 'No session' }))
      : handler(path, opts),
  );
  const manager = createSessionManager(request as never);
  render(
    <AuthProvider manager={manager}>
      <LoginForm />
    </AuthProvider>,
  );
  return { manager, request };
}

beforeEach(() => {
  replace.mockClear();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState({}, '', '/login');
});

describe('LoginForm', () => {
  it('names each missing field instead of failing silently', async () => {
    const { request } = renderLogin();
    expect(screen.getByRole('button', { name: 'Sign in' }).closest('form')).toHaveAttribute(
      'method',
      'post',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(await screen.findByText('Enter your password')).toBeInTheDocument();
    expect(request).not.toHaveBeenCalledWith('/auth/login', expect.anything(), expect.anything());
  });

  it('signs in with a normalized email and goes to the page asked for', async () => {
    window.history.replaceState({}, '', '/login?next=%2Forders');
    const { request } = renderLogin(() => Promise.resolve(okSession()));
    await userEvent.type(screen.getByLabelText('Email'), '  Sita@Example.COM ');
    await userEvent.type(screen.getByLabelText('Password'), 'whatever');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/orders'));
    expect(request).toHaveBeenCalledWith(
      '/auth/login',
      {
        method: 'POST',
        body: { email: 'sita@example.com', password: 'whatever', rememberMe: false },
      },
      expect.anything(),
    );
  });

  it('sends remember me when selected', async () => {
    const { request } = renderLogin(() => Promise.resolve(okSession()));
    await userEvent.type(screen.getByLabelText('Email'), 'sita@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'whatever');
    await userEvent.click(screen.getByLabelText('Remember me on this device'));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/auth/login',
        {
          method: 'POST',
          body: { email: 'sita@example.com', password: 'whatever', rememberMe: true },
        },
        expect.anything(),
      ),
    );
  });

  it('restores remembered email from localStorage when remember me was previously used', async () => {
    window.localStorage.setItem('scms_remembered_email', 'manufacturer@scms.test');
    renderLogin();
    await waitFor(() => {
      expect(screen.getByLabelText('Email')).toHaveValue('manufacturer@scms.test');
      expect(screen.getByLabelText('Remember me on this device')).toBeChecked();
    });
  });

  it('saves remembered email to localStorage on successful login with remember me', async () => {
    renderLogin(() => Promise.resolve(okSession()));
    await userEvent.type(screen.getByLabelText('Email'), 'manufacturer@scms.test');
    await userEvent.type(screen.getByLabelText('Password'), 'Demo-Pass-123!');
    await userEvent.click(screen.getByLabelText('Remember me on this device'));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(window.localStorage.getItem('scms_remembered_email')).toBe('manufacturer@scms.test');
    });
  });

  it('clears remembered email from localStorage when signing in with remember me unchecked', async () => {
    window.localStorage.setItem('scms_remembered_email', 'old-org@scms.test');
    renderLogin(() => Promise.resolve(okSession()));
    await waitFor(() => {
      expect(screen.getByLabelText('Email')).toHaveValue('old-org@scms.test');
    });
    await userEvent.click(screen.getByLabelText('Remember me on this device'));
    await userEvent.type(screen.getByLabelText('Password'), 'Demo-Pass-123!');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(window.localStorage.getItem('scms_remembered_email')).toBeNull();
    });
  });

  it('shows a plain message for wrong credentials and stays on the page', async () => {
    renderLogin(() =>
      Promise.reject(new ApiError({ status: 401, code: 'invalid_credentials', title: 'Invalid' })),
    );
    await userEvent.type(screen.getByLabelText('Email'), 'sita@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The email or password is not right',
    );
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows a rate-limit message and re-enables sign in after a 429', async () => {
    renderLogin(() =>
      Promise.reject(new ApiError({ status: 429, code: 'rate_limited', title: 'Too many requests' })),
    );
    await userEvent.type(screen.getByLabelText('Email'), 'sita@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Wait a moment and try again.',
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled());
  });

  it('shows a reference to quote when the server fails', async () => {
    renderLogin(() =>
      Promise.reject(
        new ApiError({ status: 500, code: 'internal_error', title: 'x', requestId: 'req-abc-123' }),
      ),
    );
    await userEvent.type(screen.getByLabelText('Email'), 'sita@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong on our side');
    expect(alert).toHaveTextContent('req-abc-123');
  });

  it('can reveal the password', async () => {
    renderLogin();
    const field = screen.getByLabelText('Password');
    expect(field).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(field).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

describe('password rules', () => {
  it('evaluates each rule', () => {
    expect(
      passwordChecks('abc')
        .filter((c) => c.met)
        .map((c) => c.id),
    ).toEqual(['lower']);
    expect(passwordChecks('Xk9!vQ2#mLpz').every((c) => c.met)).toBe(true);
  });
  it('announces progress to screen readers', () => {
    render(<PasswordRequirements value="abc" />);
    expect(screen.getByText('4 password rules still to meet.')).toBeInTheDocument();
  });
});
