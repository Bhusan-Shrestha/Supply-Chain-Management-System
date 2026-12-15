import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from './modal';

describe('Modal', () => {
  it('starts in the first field and closes on Escape, not on an outside click', async () => {
    const onClose = vi.fn();
    render(
      <>
        <p>page behind</p>
        <Modal label="Add thing" onClose={onClose}>
          <button type="button">Close</button>
          <input aria-label="Name" />
        </Modal>
      </>,
    );
    expect(screen.getByRole('dialog', { name: 'Add thing' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));
    await userEvent.click(screen.getByText('page behind'), { pointerEventsCheck: 0 });
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
