import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CopyLinkButton } from './CopyLinkButton';

const URL_ = 'http://localhost:3000/join/k3mq-x7dp-2wzn-hb4a';

describe('CopyLinkButton', () => {
  it('names the meeting for screen readers and copies the link', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    render(<CopyLinkButton url={URL_} title="Follow-up" />);

    await user.click(screen.getByRole('button', { name: 'Copy join link for Follow-up' }));

    expect(write).toHaveBeenCalledWith(URL_);
    expect(screen.getByRole('status')).toHaveTextContent('Link copied.');
    expect(screen.getByRole('button')).toHaveTextContent('Copied');
  });

  it('shows the link to copy by hand when the browser refuses', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    render(<CopyLinkButton url={URL_} title="Follow-up" />);

    await user.click(screen.getByRole('button'));

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Could not copy');
    expect(status).toHaveTextContent(URL_);
    expect(screen.getByRole('button')).toHaveTextContent('Copy link');
  });

  it('goes back to "Copy link" after a few seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      // Own stub: this test is about the timer, not about the clipboard.
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: vi.fn().mockResolvedValue(undefined) },
      });
      render(<CopyLinkButton url={URL_} title="Follow-up" />);

      await user.click(screen.getByRole('button'));
      await vi.waitFor(() => expect(screen.getByRole('button')).toHaveTextContent('Copied'));
      await act(() => vi.advanceTimersByTimeAsync(4100));

      expect(screen.getByRole('button')).toHaveTextContent('Copy link');
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    } finally {
      vi.useRealTimers();
    }
  });
});
