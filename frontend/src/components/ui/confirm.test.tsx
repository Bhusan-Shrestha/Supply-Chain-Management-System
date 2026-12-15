import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ConfirmHost, confirmAction } from './confirm';

describe('confirmAction', () => {
  const ask = () => {
    let answer!: Promise<boolean>;
    act(() => {
      answer = confirmAction({ title: 'Delete it?', action: 'Delete' });
    });
    return answer;
  };

  it('is true only for the action button', async () => {
    render(<ConfirmHost />);
    const yes = ask();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await yes).toBe(true);

    const no = ask();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await no).toBe(false);
  });

  it('starts on Cancel, so Enter or Escape change nothing', async () => {
    render(<ConfirmHost />);
    for (const key of ['{Enter}', '{Escape}']) {
      const answer = ask();
      await userEvent.keyboard(key);
      expect(await answer).toBe(false);
    }
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
