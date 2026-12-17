'use client';

import { ArrowDown, Loader2, Send } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

import { Avatar } from '@/components/ui/avatar';
import { useCurrentUser } from '@/features/auth/current-user';
import { cn } from '@/lib/utils';
import {
  checkDraft,
  COUNTER_FROM,
  describeSendError,
  formatMessageTime,
  groupMessages,
  MAX_MESSAGE_LENGTH,
  TOO_LONG_MESSAGE,
} from './messages';
import type { ChatMessage } from './types';
import { useChat } from './use-chat';
import type { LiveStatus } from './use-chat-socket';

/** Closer to the bottom than this counts as "reading the latest". */
const STICK_PX = 48;

const LIVE_NOTICES: Record<Exclude<LiveStatus, 'live'>, string> = {
  connecting: 'Connecting to live chat...',
  reconnecting: 'Reconnecting... New messages may be delayed.',
  unavailable: 'Live chat is not available. Reload to see new messages.',
};

function Bubble({
  message,
  own,
  first,
  last,
  timeZone,
}: {
  message: ChatMessage;
  own: boolean;
  first: boolean;
  last: boolean;
  timeZone?: string;
}) {
  const name = own ? 'You' : message.sender.name;
  return (
    <li
      className={cn(
        'flex items-end gap-2 motion-safe:animate-[chat-in_180ms_ease-out]',
        own && 'flex-row-reverse',
        first ? 'mt-3' : 'mt-1',
      )}
    >
      <div className="w-8 shrink-0">{last && <Avatar name={message.sender.name} size="sm" />}</div>
      <div className={cn('flex min-w-0 max-w-[85%] flex-col', own ? 'items-end' : 'items-start')}>
        {/* Every message names its sender for screen readers; only the first of a run shows it. */}
        <p className={cn('text-[13px] leading-[18px] font-medium text-ink', !first && 'sr-only')}>
          {name}
        </p>
        <p
          className={cn(
            'rounded-2xl px-4 py-2.5 text-base leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]',
            own ? 'bg-[image:var(--grad-primary)] text-white' : 'bg-bubble-in text-ink',
          )}
        >
          {message.text}
        </p>
        <time dateTime={message.createdAt} className="mt-0.5 text-[13px] leading-[18px] text-ink">
          {formatMessageTime(message.createdAt, timeZone)}
        </time>
      </div>
    </li>
  );
}

function MessageLog({
  messages,
  ownId,
  timeZone,
}: {
  messages: ChatMessage[];
  ownId: string | undefined;
  timeZone?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // Whether the person is reading the newest messages, so a new one scrolls into view only then.
  const atBottom = useRef(true);
  const count = useRef(0);
  const [unseen, setUnseen] = useState(false);

  const last = messages.at(-1);
  const lastIsOwn = last !== undefined && last.sender.id === ownId;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const grew = messages.length > count.current;
    count.current = messages.length;
    if (atBottom.current || (grew && lastIsOwn)) {
      el.scrollTop = el.scrollHeight;
      atBottom.current = true;
      setUnseen(false);
    } else if (grew) {
      setUnseen(true);
    }
  }, [messages.length, lastIsOwn]);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX;
    if (atBottom.current) setUnseen(false);
  }

  function jumpToLatest() {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
    atBottom.current = true;
    setUnseen(false);
  }

  return (
    <div className="relative min-h-0 flex-1">
      {/* A log region: screen readers announce each message added to it. Focusable so the
          keyboard can scroll it. */}
      <div
        ref={scroller}
        role="log"
        aria-label="Messages"
        tabIndex={0}
        onScroll={onScroll}
        className="size-full overflow-y-auto rounded-lg pr-1"
      >
        {messages.length === 0 ? (
          <p className="mt-2 text-base text-ink">No messages yet. Say hello.</p>
        ) : (
          <ol>
            {groupMessages(messages).map(({ message, first, last: end }) => (
              <Bubble
                key={message.id}
                message={message}
                own={message.sender.id === ownId}
                first={first}
                last={end}
                timeZone={timeZone}
              />
            ))}
          </ol>
        )}
      </div>
      {unseen && (
        <button
          type="button"
          onClick={jumpToLatest}
          className="absolute bottom-2 left-1/2 flex min-h-11 -translate-x-1/2 items-center gap-1.5 rounded-pill bg-purple-800 px-4 text-sm font-semibold text-white shadow-btn"
        >
          <ArrowDown className="size-4" aria-hidden="true" />
          New messages
        </button>
      )}
    </div>
  );
}

function Composer({
  onSend,
  sending,
  error,
  onEdit,
}: {
  onSend: (text: string, onSent: () => void) => void;
  sending: boolean;
  error: string | null;
  onEdit: () => void;
}) {
  const [draft, setDraft] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);

  // Grow with the text, up to the field's max height, then scroll.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  const check = checkDraft(draft);
  const tooLong = draft.trim().length > MAX_MESSAGE_LENGTH;
  const canSend = check.ok && !sending;
  const remaining = MAX_MESSAGE_LENGTH - draft.trim().length;

  function submit() {
    if (!check.ok || sending) return;
    const sent = draft;
    onSend(check.text, () => {
      // Clear only what was sent: the person may have started the next message meanwhile.
      setDraft((current) => (current === sent ? '' : current));
      field.current?.focus();
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter adds a line. Enter that confirms an IME choice must not send.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="mt-3 rounded-input bg-glass-strong p-3 shadow-tile"
    >
      <label htmlFor="chat-message" className="sr-only">
        Message
      </label>
      <textarea
        id="chat-message"
        ref={field}
        rows={1}
        value={draft}
        placeholder="Type a message..."
        aria-invalid={tooLong || undefined}
        aria-describedby="chat-hint"
        onChange={(event) => {
          setDraft(event.target.value);
          onEdit();
        }}
        onKeyDown={onKeyDown}
        className="block max-h-36 w-full resize-none bg-transparent text-base leading-6 text-ink placeholder:text-ink"
      />
      <div className="mt-2 flex items-center justify-between gap-3 border-t border-purple-200 pt-2">
        <p id="chat-hint" className="text-[13px] leading-[18px] text-ink">
          {draft.trim().length >= COUNTER_FROM && !tooLong
            ? `${remaining} characters left`
            : 'Enter to send, Shift+Enter for a new line'}
        </p>
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send message"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-[image:var(--grad-primary)] text-white shadow-btn focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-800 disabled:opacity-50"
        >
          {sending ? (
            <Loader2
              className="size-5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <Send className="size-5" aria-hidden="true" />
          )}
        </button>
      </div>
      {(tooLong || error) && (
        <p role="alert" className="mt-2 text-sm font-medium text-danger">
          {tooLong ? TOO_LONG_MESSAGE : error}
        </p>
      )}
    </form>
  );
}

/**
 * The in-call chat: history, messages as they arrive, and a composer. It fills the height of the
 * panel it is put in, and only the message list scrolls.
 */
export function ChatPanel({ meetingId }: { meetingId: string }) {
  const user = useCurrentUser();
  const chat = useChat(meetingId);
  const { send } = chat;

  return (
    <div className="flex size-full min-h-0 flex-col">
      <h3 className="text-[22px] leading-7 font-bold text-purple-800">Chat</h3>

      {chat.live !== 'live' && (
        <p role="status" className="mt-2 text-sm font-medium text-ink">
          {LIVE_NOTICES[chat.live]}
        </p>
      )}

      {chat.loading ? (
        <p role="status" className="mt-3 flex items-center gap-2 text-base text-ink">
          <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Loading messages...
        </p>
      ) : chat.failed ? (
        <div role="alert" className="mt-3 space-y-2">
          <p className="font-medium text-danger">Could not load the messages.</p>
          <button
            type="button"
            onClick={chat.retry}
            className="min-h-11 rounded-pill px-4 font-semibold text-purple-800 underline"
          >
            Try again
          </button>
        </div>
      ) : (
        // Mounted only once the history is in, so screen readers do not read it all out as new.
        <MessageLog messages={chat.messages} ownId={user?.id} timeZone={user?.timezone} />
      )}

      <Composer
        sending={send.isPending}
        error={send.isError ? describeSendError(send.error) : null}
        onEdit={() => send.isError && send.reset()}
        onSend={(text, onSent) => send.mutate(text, { onSuccess: onSent })}
      />
    </div>
  );
}
