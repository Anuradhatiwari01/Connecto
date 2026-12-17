import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { formatMessageTime } from './messages';
import type { ChatMessage } from './types';

/**
 * One message: the sender's avatar, name, the text and the time. Your own are purple and on the
 * right, everyone else's neutral and on the left. The text is a text node, so it is never read as HTML.
 */
export function MessageBubble({
  message,
  own,
  first,
  last,
  timeZone,
  animated = true,
}: {
  message: ChatMessage;
  own: boolean;
  first: boolean;
  last: boolean;
  timeZone?: string;
  /** Fade in, for a message that arrives while the panel is open. */
  animated?: boolean;
}) {
  const name = own ? 'You' : message.sender.name;
  return (
    <li
      className={cn(
        'flex items-end gap-2',
        animated && 'motion-safe:animate-[chat-in_180ms_ease-out]',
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
