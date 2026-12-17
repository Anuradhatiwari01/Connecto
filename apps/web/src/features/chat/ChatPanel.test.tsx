import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { host, renderApp } from '@/testing/app-render';
import { ChatPanel } from './ChatPanel';
import { MAX_MESSAGE_LENGTH } from './messages';
import type { ChatMessage } from './types';

const MEETING = '3f8e5a52-1c0e-4d0c-9f43-7d2f6f0f9a11';

const { get, post, getToken, io, fake } = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;
  const fake = {
    handlers: new Map<string, Handler>(),
    emitted: [] as { event: string; payload: unknown; ack?: (reply: unknown) => void }[],
    active: true,
    connect: vi.fn(),
    disconnect: vi.fn(),
    removeAllListeners: vi.fn(),
    options: undefined as undefined | Record<string, unknown>,
    on(event: string, handler: Handler) {
      fake.handlers.set(event, handler);
      return fake;
    },
    emit(event: string, payload: unknown, ack?: (reply: unknown) => void) {
      fake.emitted.push({ event, payload, ack });
      return fake;
    },
    /** What the server does: an event reaches the handler the component registered. */
    receive(event: string, ...args: unknown[]) {
      fake.handlers.get(event)?.(...args);
    },
  };
  return {
    get: vi.fn(),
    post: vi.fn(),
    getToken: vi.fn(),
    fake,
    io: vi.fn((_url: string, options: Record<string, unknown>) => {
      fake.options = options;
      return fake;
    }),
  };
});

vi.mock('@/features/auth/api', () => ({ api: { get, post } }));
vi.mock('@/features/auth/token', () => ({ getAccessToken: getToken }));
vi.mock('socket.io-client', () => ({ io }));

const alice = { id: host.id, name: host.name };
const bob = { id: 'u2', name: 'Bob Jones' };
let counter = 0;

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  counter += 1;
  return {
    id: `msg-${String(counter).padStart(3, '0')}`,
    meetingId: MEETING,
    sender: bob,
    text: `Message ${counter}`,
    createdAt: new Date(Date.UTC(2026, 11, 1, 10, counter)).toISOString(),
    ...overrides,
  };
}

function history(...items: ChatMessage[]) {
  get.mockResolvedValue({ items, nextCursor: null });
}

/** The server accepts the room join. */
function joined() {
  act(() => {
    fake.receive('connect');
  });
  const join = fake.emitted.filter((e) => e.event === 'meeting.join').at(-1);
  act(() => join?.ack?.({ ok: true, data: { meetingId: MEETING } }));
}

function renderChat() {
  return { user: userEvent.setup(), ...renderApp(<ChatPanel meetingId={MEETING} />) };
}

const log = () => screen.getByRole('log', { name: 'Messages' });
const box = () => screen.getByRole('textbox', { name: 'Message' });
const authFn = () => fake.options!.auth as (cb: (data: object) => void) => void;
const EMPTY = 'No messages yet. Say hello.';

describe('ChatPanel', () => {
  beforeEach(() => {
    vi.useRealTimers();
    get.mockReset();
    post.mockReset();
    getToken.mockReset().mockResolvedValue('token-1');
    io.mockClear();
    fake.handlers.clear();
    fake.emitted.length = 0;
    fake.active = true;
    fake.connect.mockClear();
    fake.disconnect.mockClear();
    fake.removeAllListeners.mockClear();
    counter = 0;
  });

  describe('history', () => {
    it('loads the history and shows each message with its sender and time', async () => {
      history(
        message({ sender: bob, text: 'Hello there', createdAt: '2026-12-01T10:15:00.000Z' }),
        message({ sender: alice, text: 'Hi Bob', createdAt: '2026-12-01T10:16:00.000Z' }),
      );
      renderChat();

      const messages = await within(await screen.findByRole('log')).findAllByRole('listitem');
      expect(messages).toHaveLength(2);
      expect(within(messages[0]!).getByText('Bob Jones')).toBeInTheDocument();
      expect(within(messages[0]!).getByText('Hello there')).toBeInTheDocument();
      expect(within(messages[1]!).getByText('You')).toBeInTheDocument();
      // A <time> element carries the machine-readable time.
      const time = messages[0]!.querySelector('time');
      expect(time).toHaveAttribute('datetime', '2026-12-01T10:15:00.000Z');
      expect(time).toHaveTextContent(/^\d{1,2}:\d{2} (AM|PM)$/);
    });

    it('asks for the history 100 at a time and follows the cursor to the end', async () => {
      get
        .mockResolvedValueOnce({ items: [message({ text: 'first page' })], nextCursor: 'c1' })
        .mockResolvedValueOnce({ items: [message({ text: 'second page' })], nextCursor: null });
      renderChat();

      expect(await screen.findByText('second page')).toBeInTheDocument();
      expect(screen.getByText('first page')).toBeInTheDocument();
      expect(get).toHaveBeenNthCalledWith(
        1,
        `/meetings/${MEETING}/messages?limit=100`,
        expect.anything(),
      );
      expect(get).toHaveBeenNthCalledWith(
        2,
        `/meetings/${MEETING}/messages?limit=100&cursor=c1`,
        expect.anything(),
      );
    });

    it('says it is loading, then that there is nothing yet', async () => {
      history();
      renderChat();

      expect(screen.getByText('Loading messages...')).toBeInTheDocument();
      expect(await screen.findByText(EMPTY)).toBeInTheDocument();
    });

    it('says so when the history cannot be loaded, and loads it on Try again', async () => {
      get.mockRejectedValueOnce(new ApiError(500, 'x'));
      const { user } = renderChat();
      expect(await screen.findByText('Could not load the messages.')).toBeInTheDocument();

      history(message({ text: 'back again' }));
      await user.click(screen.getByRole('button', { name: 'Try again' }));

      expect(await screen.findByText('back again')).toBeInTheDocument();
    });
  });

  describe('who said what', () => {
    it('shows your messages in purple and the others in neutral, right and left', async () => {
      history(
        message({ sender: bob, text: 'from Bob' }),
        message({ sender: alice, text: 'from me' }),
      );
      renderChat();

      const mine = (await screen.findByText('from me')).closest('li')!;
      const theirs = screen.getByText('from Bob').closest('li')!;
      expect(mine).toHaveClass('flex-row-reverse');
      expect(screen.getByText('from me')).toHaveClass('text-white');
      expect(theirs).not.toHaveClass('flex-row-reverse');
      expect(screen.getByText('from Bob')).toHaveClass('bg-bubble-in');
    });

    it('names the sender once per run, but every message is still named for screen readers', async () => {
      history(
        message({ sender: bob, text: 'one', createdAt: '2026-12-01T10:01:00.000Z' }),
        message({ sender: bob, text: 'two', createdAt: '2026-12-01T10:02:00.000Z' }),
      );
      renderChat();

      const items = await screen.findAllByRole('listitem');
      const labels = items.map((li) => within(li).getByText('Bob Jones'));
      expect(labels[0]).not.toHaveClass('sr-only');
      expect(labels[1]).toHaveClass('sr-only');
    });
  });

  describe('safety', () => {
    it('shows message text as text, never as HTML', async () => {
      const text = '<img src=x onerror="alert(1)"><b>bold</b>';
      history(message({ text }));
      renderChat();

      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(log().querySelector('img, b')).toBeNull();
    });

    it('keeps line breaks and long words inside the bubble', async () => {
      history(message({ text: 'line one\nline two' }));
      renderChat();

      const bubble = await screen.findByText(/line one/);
      expect(bubble).toHaveClass('whitespace-pre-wrap');
      expect(bubble.className).toContain('overflow-wrap:anywhere');
    });
  });

  describe('live connection', () => {
    it('connects over WebSocket to /ws with a fresh token, and joins the meeting room', async () => {
      history();
      renderChat();
      await screen.findByText(EMPTY);

      expect(io).toHaveBeenCalledWith(
        expect.stringMatching(/^http/),
        expect.objectContaining({ path: '/ws', transports: ['websocket'] }),
      );
      const send = vi.fn();
      authFn()(send);
      await waitFor(() => expect(send).toHaveBeenCalledWith({ token: 'token-1' }));

      act(() => fake.receive('connect'));
      expect(fake.emitted.at(-1)).toMatchObject({
        event: 'meeting.join',
        payload: { meetingId: MEETING },
      });
    });

    it('asks for a token each time it connects, and forces a new one after the old one expired', async () => {
      history();
      renderChat();

      authFn()(vi.fn());
      expect(getToken).toHaveBeenLastCalledWith({ forceRefresh: false });

      act(() => fake.receive('auth.expired'));
      authFn()(vi.fn());
      expect(getToken).toHaveBeenLastCalledWith({ forceRefresh: true });
    });

    it('connects without a token when there is none, and lets the server refuse it', async () => {
      history();
      getToken.mockRejectedValue(new Error('signed out'));
      renderChat();
      const send = vi.fn();

      authFn()(send);

      await waitFor(() => expect(send).toHaveBeenCalledWith({}));
    });

    it('shows a message that arrives live, once, at the end', async () => {
      history(message({ text: 'earlier' }));
      renderChat();
      await screen.findByText('earlier');
      joined();

      act(() => fake.receive('chat.message', message({ text: 'just now' })));

      const texts = within(log())
        .getAllByRole('listitem')
        .map((li) => li.textContent);
      expect(texts).toHaveLength(2);
      expect(texts[1]).toContain('just now');
    });

    it('does not show the same message twice', async () => {
      history();
      renderChat();
      await screen.findByText(EMPTY);
      joined();
      const once = message({ text: 'only once' });

      act(() => {
        fake.receive('chat.message', once);
        fake.receive('chat.message', { ...once });
      });

      expect(screen.getAllByText('only once')).toHaveLength(1);
    });

    it('ignores messages for another meeting and anything that is not a message', async () => {
      history();
      renderChat();
      await screen.findByText(EMPTY);
      joined();

      act(() => {
        fake.receive('chat.message', message({ meetingId: 'someone-elses', text: 'other room' }));
        fake.receive('chat.message', { id: 5 });
        fake.receive('chat.message', null);
        fake.receive('chat.message', 'text');
      });

      expect(screen.queryByText('other room')).not.toBeInTheDocument();
      expect(screen.getByText(EMPTY)).toBeInTheDocument();
    });

    it('says it is connecting until the room is joined, then says nothing', async () => {
      history();
      renderChat();
      await screen.findByText(EMPTY);
      expect(screen.getByText('Connecting to live chat...')).toBeInTheDocument();

      joined();

      expect(screen.queryByText(/live chat/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Reconnecting/)).not.toBeInTheDocument();
    });

    it('says so when the server will not let this person into the room', async () => {
      history();
      renderChat();
      await screen.findByText(EMPTY);

      act(() => fake.receive('connect'));
      const join = fake.emitted.find((e) => e.event === 'meeting.join');
      act(() => join?.ack?.({ ok: false, error: { status: 403, message: 'no' } }));

      expect(
        screen.getByText('Live chat is not available. Reload to see new messages.'),
      ).toBeVisible();
    });

    it('leaves the room by closing the connection when the panel closes', async () => {
      history();
      const { unmount } = renderChat();
      await screen.findByText(EMPTY);

      unmount();

      expect(fake.disconnect).toHaveBeenCalled();
      expect(fake.removeAllListeners).toHaveBeenCalled();
    });
  });

  describe('reconnecting', () => {
    it('reloads the history on rejoining, so nothing missed is lost and nothing repeats', async () => {
      const seen = message({ text: 'seen before the drop' });
      history(seen);
      renderChat();
      await screen.findByText('seen before the drop');
      joined();
      const callsBefore = get.mock.calls.length;

      act(() => fake.receive('disconnect', 'transport close'));
      expect(screen.getByText('Reconnecting... New messages may be delayed.')).toBeVisible();

      // While offline, one message was sent. The reloaded history has it and the earlier one.
      const missed = message({ text: 'sent while offline' });
      history(seen, missed);
      joined();

      expect(await screen.findByText('sent while offline')).toBeInTheDocument();
      expect(get.mock.calls.length).toBeGreaterThan(callsBefore);
      expect(screen.getAllByText('seen before the drop')).toHaveLength(1);
      expect(screen.getAllByText('sent while offline')).toHaveLength(1);
      expect(screen.queryByText(/Reconnecting/)).not.toBeInTheDocument();
    });

    it('keeps a message that arrived live while the history was reloading', async () => {
      const seen = message({ text: 'old' });
      history(seen);
      renderChat();
      await screen.findByText('old');
      joined();

      // The reload is slow. A live message lands, then the reload answers without it.
      let finish: (value: unknown) => void = () => {};
      get.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      act(() => fake.receive('disconnect', 'transport close'));
      joined();
      act(() => fake.receive('chat.message', message({ text: 'arrived mid reload' })));
      await act(async () => finish({ items: [seen], nextCursor: null }));

      expect(screen.getByText('arrived mid reload')).toBeInTheDocument();
      expect(screen.getByText('old')).toBeInTheDocument();
    });

    it('reconnects by itself when the server closed the connection because the token ran out', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      history();
      renderChat();
      await screen.findByText(EMPTY);
      joined();

      act(() => {
        fake.receive('auth.expired');
        fake.receive('disconnect', 'io server disconnect');
      });
      expect(fake.connect).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(1_000);
      });

      expect(fake.connect).toHaveBeenCalledTimes(1);
    });

    it('waits longer each time when the server keeps closing the connection', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      history();
      renderChat();
      await screen.findByText(EMPTY);

      act(() => fake.receive('disconnect', 'io server disconnect'));
      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      expect(fake.connect).toHaveBeenCalledTimes(1);

      // The second wait is 2s, not 1s.
      act(() => fake.receive('disconnect', 'io server disconnect'));
      act(() => {
        vi.advanceTimersByTime(1_999);
      });
      expect(fake.connect).toHaveBeenCalledTimes(1);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(fake.connect).toHaveBeenCalledTimes(2);
    });

    it('retries a connection the server refused, with a new token', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      history();
      renderChat();
      await screen.findByText(EMPTY);
      fake.active = false;

      act(() => fake.receive('connect_error', new Error('unauthorized')));
      expect(screen.getByText(/Reconnecting/)).toBeVisible();
      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      expect(fake.connect).toHaveBeenCalledTimes(1);

      authFn()(vi.fn());
      expect(getToken).toHaveBeenLastCalledWith({ forceRefresh: true });
    });

    it('leaves a failed connection to the client when the client is retrying by itself', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      history();
      renderChat();
      await screen.findByText(EMPTY);

      act(() => fake.receive('connect_error', new Error('websocket error')));
      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      expect(fake.connect).not.toHaveBeenCalled();
      expect(screen.getByText(/Reconnecting/)).toBeVisible();
    });
  });

  describe('sending', () => {
    it('sends the trimmed text on Enter, shows it once, and clears the box', async () => {
      history();
      post.mockImplementation(async (_path: string, body: { text: string }) =>
        message({ sender: alice, text: body.text }),
      );
      const { user } = renderChat();
      await screen.findByText(EMPTY);

      await user.type(box(), '  Can you hear me?  {Enter}');

      await waitFor(() => expect(box()).toHaveValue(''));
      expect(post).toHaveBeenCalledWith(`/meetings/${MEETING}/messages`, {
        text: 'Can you hear me?',
      });
      expect(screen.getAllByText('Can you hear me?')).toHaveLength(1);
      expect(box()).toHaveFocus();
    });

    it('does not show the message twice when the live broadcast of it arrives as well', async () => {
      history();
      const saved = message({ sender: alice, text: 'both ways' });
      post.mockResolvedValue(saved);
      const { user } = renderChat();
      await screen.findByText(EMPTY);
      joined();

      // The broadcast beats the reply this time.
      act(() => fake.receive('chat.message', saved));
      await user.type(box(), 'both ways{Enter}');

      await waitFor(() => expect(post).toHaveBeenCalled());
      expect(screen.getAllByText('both ways')).toHaveLength(1);
    });

    it('sends with the button, which is named for screen readers', async () => {
      history();
      post.mockResolvedValue(message({ sender: alice, text: 'by button' }));
      const { user } = renderChat();
      await screen.findByText(EMPTY);

      await user.type(box(), 'by button');
      await user.click(screen.getByRole('button', { name: 'Send message' }));

      await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    });

    it('adds a new line on Shift+Enter instead of sending', async () => {
      history();
      const { user } = renderChat();
      await screen.findByText(EMPTY);

      await user.type(box(), 'one{Shift>}{Enter}{/Shift}two');

      expect(box()).toHaveValue('one\ntwo');
      expect(post).not.toHaveBeenCalled();
    });

    it('does not send while an input method is composing', async () => {
      history();
      renderChat();
      await screen.findByText(EMPTY);

      fireEvent.change(box(), { target: { value: 'konnichiwa' } });
      fireEvent.keyDown(box(), { key: 'Enter', isComposing: true });

      expect(post).not.toHaveBeenCalled();
    });

    it('will not send an empty or blank message', async () => {
      history();
      const { user } = renderChat();
      await screen.findByText(EMPTY);
      const sendButton = screen.getByRole('button', { name: 'Send message' });
      expect(sendButton).toBeDisabled();

      await user.type(box(), '   {Enter}');

      expect(sendButton).toBeDisabled();
      expect(post).not.toHaveBeenCalled();
    });

    it('sends one message when Enter is pressed twice while the first is on its way', async () => {
      history();
      let finish: (value: unknown) => void = () => {};
      post.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const { user } = renderChat();
      await screen.findByText(EMPTY);

      await user.type(box(), 'hello{Enter}');
      expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
      await user.keyboard('{Enter}');
      await act(async () => finish(message({ sender: alice, text: 'hello' })));

      expect(post).toHaveBeenCalledTimes(1);
    });

    it('keeps what the person started typing while the last message was being sent', async () => {
      history();
      let finish: (value: unknown) => void = () => {};
      post.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const { user } = renderChat();
      await screen.findByText(EMPTY);

      await user.type(box(), 'first{Enter}');
      await user.type(box(), ' next');
      await act(async () => finish(message({ sender: alice, text: 'first' })));

      expect(box()).toHaveValue('first next');
    });
  });

  describe('limits and errors', () => {
    it('allows exactly the limit, and refuses one more with a clear message', async () => {
      history();
      renderChat();
      await screen.findByText(EMPTY);
      const sendButton = screen.getByRole('button', { name: 'Send message' });

      fireEvent.change(box(), { target: { value: 'a'.repeat(MAX_MESSAGE_LENGTH) } });
      expect(sendButton).toBeEnabled();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();

      fireEvent.change(box(), { target: { value: 'a'.repeat(MAX_MESSAGE_LENGTH + 1) } });
      expect(sendButton).toBeDisabled();
      expect(screen.getByRole('alert')).toHaveTextContent(/up to 2000 characters/);
      expect(box()).toHaveAttribute('aria-invalid', 'true');
      fireEvent.keyDown(box(), { key: 'Enter' });
      expect(post).not.toHaveBeenCalled();
    });

    it('counts down the characters left as the limit gets close', async () => {
      history();
      renderChat();
      await screen.findByText(EMPTY);
      expect(screen.getByText(/Enter to send/)).toBeInTheDocument();

      fireEvent.change(box(), { target: { value: 'a'.repeat(1950) } });

      expect(screen.getByText('50 characters left')).toBeInTheDocument();
      expect(box()).toHaveAccessibleDescription('50 characters left');
    });

    it.each([
      [429, /too quickly/],
      [410, /chat is read only/],
      [403, /no longer send/],
      [0, /Could not reach the server/],
      [500, /Could not send your message/],
    ])('explains a failed send (status %i) and keeps the draft', async (status, pattern) => {
      history();
      post.mockRejectedValue(new ApiError(status, 'x'));
      const { user } = renderChat();
      await screen.findByText(EMPTY);

      await user.type(box(), 'my words{Enter}');

      expect(await screen.findByRole('alert')).toHaveTextContent(pattern);
      expect(box()).toHaveValue('my words');
      expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
    });

    it('clears the error when the person edits, and a retry can succeed', async () => {
      history();
      post.mockRejectedValueOnce(new ApiError(429, 'x'));
      const { user } = renderChat();
      await screen.findByText(EMPTY);
      await user.type(box(), 'try{Enter}');
      await screen.findByRole('alert');

      post.mockResolvedValue(message({ sender: alice, text: 'try again' }));
      await user.type(box(), ' again');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await user.keyboard('{Enter}');

      await waitFor(() => expect(box()).toHaveValue(''));
      expect(await screen.findAllByText('try again')).toHaveLength(1);
    });

    it('never puts the message text in the error', async () => {
      history();
      post.mockRejectedValue(new ApiError(500, 'the server said: my secret words'));
      const { user } = renderChat();
      await screen.findByText(EMPTY);

      await user.type(box(), 'my secret words{Enter}');

      expect(await screen.findByRole('alert')).not.toHaveTextContent('secret');
    });
  });

  describe('scrolling', () => {
    function scrollable(el: HTMLElement, { top }: { top: number }) {
      Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 1000 });
      Object.defineProperty(el, 'clientHeight', { configurable: true, value: 200 });
      el.scrollTop = top;
      fireEvent.scroll(el);
    }

    it('keeps the newest message in view when you are at the bottom', async () => {
      history(message({ text: 'one' }));
      renderChat();
      await screen.findByText('one');
      joined();
      Object.defineProperty(log(), 'scrollHeight', { configurable: true, value: 1000 });

      act(() => fake.receive('chat.message', message({ text: 'two' })));

      expect(log().scrollTop).toBe(1000);
      expect(screen.queryByRole('button', { name: 'New messages' })).not.toBeInTheDocument();
    });

    it('does not pull you away from older messages, and offers a way back down', async () => {
      history(message({ text: 'one' }));
      const { user } = renderChat();
      await screen.findByText('one');
      joined();
      scrollable(log(), { top: 0 });

      act(() => fake.receive('chat.message', message({ text: 'two' })));

      expect(log().scrollTop).toBe(0);
      await user.click(screen.getByRole('button', { name: 'New messages' }));
      expect(log().scrollTop).toBe(1000);
      expect(screen.queryByRole('button', { name: 'New messages' })).not.toBeInTheDocument();
    });

    it('always brings your own message into view', async () => {
      history(message({ text: 'one' }));
      post.mockResolvedValue(message({ sender: alice, text: 'mine' }));
      const { user } = renderChat();
      await screen.findByText('one');
      scrollable(log(), { top: 0 });

      await user.type(box(), 'mine{Enter}');

      await screen.findByText('mine');
      expect(log().scrollTop).toBe(1000);
    });
  });

  describe('accessibility', () => {
    it('has a labelled message log the keyboard can scroll, and a labelled message field', async () => {
      history(message());
      renderChat();

      expect(await screen.findByRole('log', { name: 'Messages' })).toHaveAttribute('tabindex', '0');
      expect(box()).toHaveAccessibleName('Message');
      expect(screen.getByRole('heading', { name: 'Chat' })).toBeInTheDocument();
    });

    it('does not announce the whole history as new messages', async () => {
      history(message(), message());
      renderChat();

      // The log is not on the page while the history loads, so its contents are not announced.
      expect(screen.queryByRole('log')).not.toBeInTheDocument();
      expect(await screen.findByRole('log')).toBeInTheDocument();
    });
  });
});
