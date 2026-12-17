import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useWaitingList } from './use-waiting-list';

const MEETING = 'm1';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const { fake } = await vi.hoisted(async () => {
  const { createFakeSocket } = await import('@/testing/fake-socket');
  return { fake: createFakeSocket() };
});
vi.mock('@/features/auth/api', () => ({ api: { get, post } }));
vi.mock('@/features/auth/token', () => ({ getAccessToken: vi.fn() }));
vi.mock('socket.io-client', () => ({
  io: (_url: string, options: Record<string, unknown>) => {
    fake.options = options;
    return fake;
  },
}));

const priya = { participantId: 'p1', name: 'Priya', guest: true, waitingSince: '2026-12-17T10:00:00Z' };
const sam = { participantId: 'p2', name: 'Sam', guest: false, waitingSince: '2026-12-17T10:01:00Z' };

function setup(enabled = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useWaitingList(MEETING, enabled), { wrapper });
}

describe('useWaitingList', () => {
  beforeEach(() => {
    fake.reset();
    get.mockReset().mockResolvedValue({ items: [priya] });
    post.mockReset().mockResolvedValue(undefined);
  });

  it('loads the list, and starts listening for changes as the host', async () => {
    const view = setup();

    await waitFor(() => expect(view.result.current.entries).toEqual([priya]));
    expect(get).toHaveBeenCalledWith(`/meetings/${MEETING}/waiting`, expect.anything());
    act(() => fake.receive('connect'));
    expect(fake.last('waiting.watch')?.payload).toEqual({ meetingId: MEETING });
  });

  it('does nothing for someone who is not the host', async () => {
    setup(false);

    expect(get).not.toHaveBeenCalled();
    expect(fake.handlers.size).toBe(0);
  });

  it('adds and removes people as the host hears about them, oldest first, without repeats', async () => {
    const view = setup();
    await waitFor(() => expect(view.result.current.entries).toHaveLength(1));

    act(() => fake.receive('waiting.joined', { meetingId: MEETING, ...sam }));
    act(() => fake.receive('waiting.joined', { meetingId: MEETING, ...sam }));
    // The cache tells its observers a moment later, not inside the same tick.
    await waitFor(() =>
      expect(view.result.current.entries.map((e) => e.name)).toEqual(['Priya', 'Sam']),
    );

    act(() =>
      fake.receive('waiting.left', { meetingId: MEETING, participantId: 'p1', outcome: 'admitted' }),
    );
    await waitFor(() => expect(view.result.current.entries.map((e) => e.name)).toEqual(['Sam']));
  });

  it('ignores news about another meeting', async () => {
    const view = setup();
    await waitFor(() => expect(view.result.current.entries).toHaveLength(1));

    act(() => fake.receive('waiting.joined', { meetingId: 'other', ...sam }));
    act(() =>
      fake.receive('waiting.left', { meetingId: 'other', participantId: 'p1', outcome: 'left' }),
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(view.result.current.entries).toEqual([priya]);
  });

  it('fetches the list again after the connection comes back, so nothing is missed', async () => {
    const view = setup();
    await waitFor(() => expect(view.result.current.entries).toHaveLength(1));
    get.mockResolvedValue({ items: [priya, sam] });

    act(() => fake.receive('connect'));
    act(() => fake.last('waiting.watch')?.ack?.({ ok: true }));

    await waitFor(() => expect(view.result.current.entries).toHaveLength(2));
  });

  it('sends the host’s answer for one person', async () => {
    const view = setup();
    await waitFor(() => expect(view.result.current.entries).toHaveLength(1));

    await act(() => view.result.current.decide.mutateAsync({ participantId: 'p1', verb: 'admit' }));

    expect(post).toHaveBeenCalledWith(`/meetings/${MEETING}/waiting/p1/admit`);
  });
});
