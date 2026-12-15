import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import VerifyEmailPage from './page';

describe('VerifyEmailPage', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('asks only for the code when the address is known, and lets it be changed', async () => {
    window.history.replaceState(null, '', '/verify-email?email=a%40b.com');
    render(<VerifyEmailPage />);
    expect(screen.queryByLabelText('Email address')).toBeNull();
    expect(screen.getByText('a@b.com')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Change email' }));
    expect(screen.getByLabelText('Email address')).toHaveProperty('value', 'a@b.com');
  });

  it('asks for the address when it is not known', () => {
    render(<VerifyEmailPage />);
    expect(screen.getByLabelText('Email address')).toBeTruthy();
  });
});
