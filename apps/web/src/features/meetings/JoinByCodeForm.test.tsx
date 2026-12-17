import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { JoinByCodeForm } from './JoinByCodeForm';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

describe('JoinByCodeForm', () => {
  beforeEach(() => {
    push.mockReset();
  });

  it('opens the join page for a typed code, in canonical form', async () => {
    const user = userEvent.setup();
    render(<JoinByCodeForm />);

    await user.type(screen.getByLabelText('Join with a code or link'), 'K3MQ X7DP 2WZN HB4A');
    await user.click(screen.getByRole('button', { name: 'Join' }));

    expect(push).toHaveBeenCalledWith('/join/k3mq-x7dp-2wzn-hb4a');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('opens the join page for a pasted link, and Enter submits', async () => {
    const user = userEvent.setup();
    render(<JoinByCodeForm />);

    await user.type(
      screen.getByLabelText('Join with a code or link'),
      'https://app.example.com/join/k3mq-x7dp-2wzn-hb4a?x=1{Enter}',
    );

    expect(push).toHaveBeenCalledWith('/join/k3mq-x7dp-2wzn-hb4a');
  });

  it.each([[''], ['hello'], ['k3mq-x7dp']])('explains %j instead of navigating', async (text) => {
    const user = userEvent.setup();
    render(<JoinByCodeForm />);

    if (text) await user.type(screen.getByLabelText('Join with a code or link'), text);
    await user.click(screen.getByRole('button', { name: 'Join' }));

    expect(screen.getByRole('alert')).toHaveTextContent('A code looks like k3mq-x7dp-2wzn-hb4a');
    expect(screen.getByLabelText('Join with a code or link')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(push).not.toHaveBeenCalled();
  });

  it('clears the error once the code is right', async () => {
    const user = userEvent.setup();
    render(<JoinByCodeForm />);
    const input = screen.getByLabelText('Join with a code or link');

    await user.type(input, 'nope');
    await user.click(screen.getByRole('button', { name: 'Join' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'k3mqx7dp2wznhb4a');
    await user.click(screen.getByRole('button', { name: 'Join' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(push).toHaveBeenCalledTimes(1);
  });
});
