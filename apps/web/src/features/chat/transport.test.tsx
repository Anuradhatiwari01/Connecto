import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderApp } from '@/testing/app-render';
import { ChatPanel } from './ChatPanel';
import { ChatTransportProvider, type ChatTransport } from './transport';
import type { ChatMessage } from './types';

const MEETING = '3f8e5a52-1c0e-4d0c-9f43-7d2f6f0f9a11';

const { memberGet, memberPost, memberToken, io, fake } = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;
  const fake = {
    handlers: new Map<string, Handler>(),
    options: undefined as undefined | Record<string, unknown>,
    on(event: string, handler: Handler) {
      fake.handlers.set(event, handler);
      return fake;
    },
    emit: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    removeAllListeners: vi.fn(),
    active: true,
  };
  return {
    memberGet: vi.fn(),
    memberPost: vi.fn(),
    memberToken: vi.fn(),
    fake,
    io: vi.fn((_url: string, options: Record<string, unknown>) => {
      fake.options = options;
      return fake;
    }),
  };
});

vi.mock('@/features/auth/api', () => ({ api: { get: memberGet, post: memberPost } }));
vi.mock('@/features/auth/token', () => ({ getAccessToken: memberToken }));
vi.mock('socket.io-client', () => ({ io }));

const guestMessage: ChatMessage = {
  id: 'm1',
  meetingId: MEETING,
  sender: { id: 'guest:p1', name: 'Priya', guest: true },
  text: 'Hello from a guest',
  createdAt: '2026-12-01T10:00:00.000Z',
};
const hostMessage: ChatMessage = {
  id: 'm2',
  meetingId: MEETING,
  sender: { id: 'u9', name: 'Dr Rao' },
  text: 'Welcome',
  createdAt: '2026-12-01T10:01:00.000Z',
};

describe('chat with a supplied transport (a guest)', () => {
  const guestGet = vi.fn();
  const guestPost = vi.fn();
  const guestToken = vi.fn();
  const transport: ChatTransport = {
    api: { get: guestGet, post: guestPost },
    getToken: guestToken,
    selfId: 'guest:p1',
  };

  beforeEach(() => {
    for (const fn of [memberGet, memberPost, memberToken, guestGet, guestPost, guestToken]) {
      fn.mockReset();
    }
    guestGet.mockResolvedValue({ items: [hostMessage, guestMessage], nextCursor: null });
    guestToken.mockResolvedValue('guest-credential');
    fake.handlers.clear();
  });

  it('reads and sends through the transport, and never touches the signed-in session', async () => {
    guestPost.mockResolvedValue({ ...guestMessage, id: 'm3', text: 'A reply' });
    const { user } = await renderGuestChat();

    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'A reply');
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() =>
      expect(guestPost).toHaveBeenCalledWith(`/meetings/${MEETING}/messages`, { text: 'A reply' }),
    );
    expect(guestGet).toHaveBeenCalledWith(
      expect.stringContaining(`/meetings/${MEETING}/messages?`),
      expect.anything(),
    );
    expect(memberGet).not.toHaveBeenCalled();
    expect(memberPost).not.toHaveBeenCalled();
    expect(memberToken).not.toHaveBeenCalled();
  });

  it('shows the guest’s own messages as "You" and others by name', async () => {
    await renderGuestChat();

    expect(await screen.findByText('Hello from a guest')).toBeVisible();
    const log = screen.getByRole('log', { name: 'Messages' });
    expect(log).toHaveTextContent('You');
    expect(log).not.toHaveTextContent('Priya');
    expect(log).toHaveTextContent('Dr Rao');
  });

  it('connects the socket with the guest credential', async () => {
    await renderGuestChat();
    const auth = fake.options!.auth as (send: (data: object) => void) => void;
    const sent = await new Promise<object>((resolve) => auth(resolve));

    expect(sent).toEqual({ token: 'guest-credential' });
    expect(memberToken).not.toHaveBeenCalled();
  });

  async function renderGuestChat() {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const view = renderApp(
      <ChatTransportProvider transport={transport}>
        <ChatPanel meetingId={MEETING} />
      </ChatTransportProvider>,
    );
    await act(async () => {});
    return { user, ...view };
  }
});
