import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WaitingList } from './WaitingList';

const NOW = new Date('2026-12-17T10:00:00Z');
const entries = [
  {
    participantId: 'p1',
    name: 'Priya Rao',
    guest: true,
    waitingSince: new Date(NOW.getTime() - 3 * 60_000).toISOString(),
  },
  {
    participantId: 'p2',
    name: 'Sam Lee',
    guest: false,
    waitingSince: new Date(NOW.getTime() - 5_000).toISOString(),
  },
];

function setup(props: Partial<React.ComponentProps<typeof WaitingList>> = {}) {
  const onDecide = vi.fn();
  render(
    <WaitingList entries={entries} pending={false} failed={false} onDecide={onDecide} {...props} />,
  );
  return { onDecide, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

describe('WaitingList', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it('shows nothing when nobody waits', () => {
    const { container } = render(
      <WaitingList entries={[]} pending={false} failed={false} onDecide={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('lists who waits and for how long, marking guests', () => {
    setup();

    expect(screen.getByRole('heading', { name: /Waiting to join/ })).toHaveTextContent('(2)');
    const [first, second] = screen.getAllByRole('listitem');
    expect(first).toHaveTextContent('Priya Rao (guest)');
    expect(first).toHaveTextContent('Waiting 3 min');
    expect(second).toHaveTextContent('Waiting just now');
  });

  it('admits and denies a person by name, so a screen reader knows who the button is for', async () => {
    const { onDecide, user } = setup();

    await user.click(screen.getByRole('button', { name: 'Admit Priya Rao' }));
    await user.click(screen.getByRole('button', { name: 'Deny Sam Lee' }));

    expect(onDecide).toHaveBeenNthCalledWith(1, 'p1', 'admit');
    expect(onDecide).toHaveBeenNthCalledWith(2, 'p2', 'deny');
  });

  it('holds the buttons while an answer is on its way', () => {
    setup({ pending: true });

    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
  });

  it('says when an answer could not be sent', () => {
    setup({ failed: true });

    expect(screen.getByRole('alert')).toHaveTextContent(/Could not send that answer/);
  });
});
