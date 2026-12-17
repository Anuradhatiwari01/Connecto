import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WaitingScreen } from './WaitingScreen';

const MEETING = 'm1';

const { fake } = await vi.hoisted(async () => {
  const { createFakeSocket } = await import('@/testing/fake-socket');
  return { fake: createFakeSocket() };
});
vi.mock('socket.io-client', () => ({
  io: (_url: string, options: Record<string, unknown>) => {
    fake.options = options;
    return fake;
  },
}));

function setup(rejoin = vi.fn().mockResolvedValue('waiting')) {
  const props = {
    onAdmitted: vi.fn(),
    onDenied: vi.fn(),
    onProblem: vi.fn(),
    onCancel: vi.fn(),
    rejoin,
  };
  const view = render(
    <WaitingScreen
      meetingId={MEETING}
      title="Follow-up"
      getToken={() => Promise.resolve('token')}
      {...props}
    />,
  );
  return { ...props, ...view };
}

/** The connection is made and the server answers the request to wait. */
function connected(status: 'waiting' | 'admitted' | 'denied' = 'waiting') {
  act(() => fake.receive('connect'));
  act(() => fake.last('waiting.enter')?.ack?.({ ok: true, data: { status } }));
}

describe('WaitingScreen', () => {
  beforeEach(() => fake.reset());

  it('says it is waiting for the host, calmly, with the meeting title', () => {
    setup();

    expect(screen.getByRole('heading', { name: 'Waiting for the host' })).toBeVisible();
    expect(screen.getByText('Follow-up')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(/The host will let you in soon/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks to wait for this meeting each time it connects', () => {
    setup();
    connected();
    act(() => fake.receive('disconnect', 'transport close'));

    expect(screen.getByRole('status')).toHaveTextContent(/Reconnecting.*keep your place/);
    act(() => fake.receive('connect'));

    const asks = fake.emitted.filter((e) => e.event === 'waiting.enter');
    expect(asks).toHaveLength(2);
    expect(asks[1]?.payload).toEqual({ meetingId: MEETING });
  });

  it('moves on when the host admits, and when the host refuses', () => {
    const { onAdmitted, onDenied } = setup();
    connected();

    act(() => fake.receive('waiting.denied', { meetingId: MEETING }));
    expect(onDenied).toHaveBeenCalledTimes(1);
    act(() => fake.receive('waiting.admitted', { meetingId: MEETING }));
    expect(onAdmitted).toHaveBeenCalledTimes(1);
  });

  it('ignores an answer about another meeting', () => {
    const { onAdmitted, onDenied } = setup();
    connected();

    act(() => fake.receive('waiting.admitted', { meetingId: 'other' }));
    act(() => fake.receive('waiting.denied', { meetingId: 'other' }));

    expect(onAdmitted).not.toHaveBeenCalled();
    expect(onDenied).not.toHaveBeenCalled();
  });

  it.each([
    ['admitted', 'onAdmitted'],
    ['denied', 'onDenied'],
  ] as const)('acts at once on an answer that came while it was away (%s)', (status, handler) => {
    const props = setup();
    connected(status);

    expect(props[handler]).toHaveBeenCalledTimes(1);
  });

  it('asks to join again when the server no longer has it on the list, then waits again', async () => {
    const rejoin = vi.fn().mockResolvedValue('waiting');
    setup(rejoin);
    act(() => fake.receive('connect'));
    await act(async () => fake.last('waiting.enter')?.ack?.({ ok: false }));

    expect(rejoin).toHaveBeenCalledTimes(1);
    expect(fake.emitted.filter((e) => e.event === 'waiting.enter')).toHaveLength(2);
  });

  it('goes on if asking again finds the host already let it in', async () => {
    const { onAdmitted } = setup(vi.fn().mockResolvedValue('admitted'));
    act(() => fake.receive('connect'));
    await act(async () => fake.last('waiting.enter')?.ack?.({ ok: false }));

    expect(onAdmitted).toHaveBeenCalledTimes(1);
  });

  it('reports why when asking again fails', async () => {
    const failure = new Error('ended');
    const { onProblem } = setup(vi.fn().mockRejectedValue(failure));
    act(() => fake.receive('connect'));
    await act(async () => fake.last('waiting.enter')?.ack?.({ ok: false }));

    expect(onProblem).toHaveBeenCalledWith(failure);
  });

  it('leaves the list when asked, then lets the caller go', async () => {
    const { onCancel } = setup();
    connected();
    await userEvent.click(screen.getByRole('button', { name: 'Leave the waiting room' }));

    expect(fake.last('waiting.leave')?.payload).toEqual({ meetingId: MEETING });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
