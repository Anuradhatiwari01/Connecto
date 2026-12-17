import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { LeaveDialog } from './LeaveDialog';

function setup(overrides: Partial<Parameters<typeof LeaveDialog>[0]> = {}) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    canEndForAll: false,
    ending: false,
    error: null,
    onLeave: vi.fn(),
    onEndForAll: vi.fn(),
    returnFocusTo: createRef<HTMLElement>(),
    ...overrides,
  };
  render(<LeaveDialog {...props} />);
  return { props, user: userEvent.setup() };
}

describe('LeaveDialog', () => {
  it('asks "Leave this consultation?" with Leave and Stay, as DESIGN.md words it', () => {
    setup();

    expect(screen.getByRole('dialog', { name: 'Leave this consultation?' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stay' })).toBeInTheDocument();
  });

  it('a participant cannot end it for everyone', () => {
    setup({ canEndForAll: false });

    expect(screen.queryByRole('button', { name: /End for everyone/ })).not.toBeInTheDocument();
  });

  it('a host can, and the text says what each choice does', () => {
    setup({ canEndForAll: true });

    expect(screen.getByRole('button', { name: 'End for everyone' })).toBeInTheDocument();
    expect(screen.getByText(/stays open for everyone else/)).toBeInTheDocument();
  });

  it('Leave, End for everyone and Stay each do their own thing', async () => {
    const { props, user } = setup({ canEndForAll: true });

    await user.click(screen.getByRole('button', { name: 'Leave' }));
    await user.click(screen.getByRole('button', { name: 'End for everyone' }));
    await user.click(screen.getByRole('button', { name: 'Stay' }));

    expect(props.onLeave).toHaveBeenCalledTimes(1);
    expect(props.onEndForAll).toHaveBeenCalledTimes(1);
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('blocks a second press while ending, and says so', () => {
    setup({ canEndForAll: true, ending: true });

    expect(screen.getByRole('button', { name: 'Ending...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeDisabled();
  });

  it('shows why ending failed, and stays open to try again', () => {
    setup({ canEndForAll: true, error: 'Could not end the consultation. Try again.' });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not end the consultation. Try again.',
    );
    expect(screen.getByRole('button', { name: 'End for everyone' })).toBeEnabled();
  });

  it('Escape closes it', async () => {
    const { props, user } = setup();

    await user.keyboard('{Escape}');

    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('returns focus to the button that opened it, since Radix only does that for its own trigger', async () => {
    const button = document.createElement('button');
    document.body.append(button);
    const returnFocusTo = { current: button };
    const user = userEvent.setup();
    const props = {
      onOpenChange: vi.fn(),
      canEndForAll: false,
      ending: false,
      error: null,
      onLeave: vi.fn(),
      onEndForAll: vi.fn(),
      returnFocusTo,
    };
    const { rerender } = render(<LeaveDialog {...props} open />);

    await user.keyboard('{Escape}');
    rerender(<LeaveDialog {...props} open={false} />);

    await waitFor(() => expect(button).toHaveFocus());
    button.remove();
  });
});
