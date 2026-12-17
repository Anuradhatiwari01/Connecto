import { ApiError } from '@/lib/api/errors';
import type { ChatMessage } from './types';

/** The API refuses longer messages. Kept in step with MAX_MESSAGE_LENGTH there. */
export const MAX_MESSAGE_LENGTH = 2000;
/** Show the remaining count once a draft is this close to the limit. */
export const COUNTER_FROM = 1800;
/** Messages from the same person this close together read as one group. */
const GROUP_WINDOW_MS = 5 * 60_000;

function byTime(a: ChatMessage, b: ChatMessage): number {
  const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  if (diff !== 0) return diff;
  // The API orders by (time, id) too, so a tie reads the same everywhere.
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Adds messages to a list, oldest first, one copy of each. A message can arrive more than once
 * (the reply to your own send, the broadcast, then a history reload after a reconnect), and in any
 * order, so merging by id is what keeps the list free of repeats and gaps.
 */
export function mergeMessages(
  current: readonly ChatMessage[],
  incoming: readonly ChatMessage[],
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const message of current) byId.set(message.id, message);
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(byTime);
}

export interface MessageGroupItem {
  message: ChatMessage;
  /** First of its group: the sender's name is shown above it. */
  first: boolean;
  /** Last of its group: the sender's avatar is shown beside it. */
  last: boolean;
}

/** Marks where each run of messages from one person starts and ends. */
export function groupMessages(messages: readonly ChatMessage[]): MessageGroupItem[] {
  const continues = (earlier: ChatMessage | undefined, later: ChatMessage | undefined): boolean =>
    earlier !== undefined &&
    later !== undefined &&
    earlier.sender.id === later.sender.id &&
    Date.parse(later.createdAt) - Date.parse(earlier.createdAt) < GROUP_WINDOW_MS;

  return messages.map((message, index) => ({
    message,
    first: !continues(messages[index - 1], message),
    last: !continues(message, messages[index + 1]),
  }));
}

/** "6:30 PM" in the person's own time zone. */
export function formatMessageTime(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(date);
}

export type DraftCheck = { ok: true; text: string } | { ok: false; reason: 'empty' | 'too-long' };

/** The same rules the API applies, checked first so a person is told before sending. */
export function checkDraft(draft: string): DraftCheck {
  const text = draft.trim();
  if (text.length === 0) return { ok: false, reason: 'empty' };
  // The database cannot store NUL characters, so they are dropped rather than refused.
  const clean = text.replaceAll('\u0000', '');
  if (clean.length === 0) return { ok: false, reason: 'empty' };
  if (clean.length > MAX_MESSAGE_LENGTH) return { ok: false, reason: 'too-long' };
  return { ok: true, text: clean };
}

export const TOO_LONG_MESSAGE = `Messages can be up to ${MAX_MESSAGE_LENGTH} characters. Shorten it to send.`;

/** What to tell the person when a send fails. Never includes the message itself. */
export function describeSendError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Could not send your message. Try again.';
  switch (error.status) {
    case 0:
      return 'Could not reach the server. Check your connection and try again.';
    case 400:
      return TOO_LONG_MESSAGE;
    case 403:
    case 404:
      return 'You can no longer send messages in this consultation.';
    case 410:
      return 'This consultation has ended, so chat is read only.';
    case 429:
      return 'You are sending messages too quickly. Wait a moment, then try again.';
    default:
      return 'Could not send your message. Try again.';
  }
}
