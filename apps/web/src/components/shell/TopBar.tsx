'use client';

import { Bell } from 'lucide-react';
import { usePathname } from 'next/navigation';

import { useCurrentUser } from '@/features/auth/current-user';
import { AccountMenu } from './AccountMenu';
import { titleFor } from './nav';

const MAX_BADGE = 99;

/**
 * The page title (the one h1 of the page) with the unread count beside it, then the bell and the
 * account menu. No solid background: only a faint line separates it from the content.
 */
export function TopBar({
  unreadChat = 0,
  hasUnseenNotifications = false,
  userName,
}: {
  unreadChat?: number;
  hasUnseenNotifications?: boolean;
  userName?: string;
}) {
  const pathname = usePathname();
  const currentUser = useCurrentUser();
  const badge = unreadChat > MAX_BADGE ? `${MAX_BADGE}+` : String(unreadChat);

  return (
    <header className="flex h-[var(--topbar-height)] shrink-0 items-center justify-between gap-4 border-b border-white/40 px-5 md:px-7">
      <div className="flex min-w-0 items-center gap-3">
        <h1 className="truncate text-[22px] leading-7 font-semibold text-purple-700">
          {titleFor(pathname)}
        </h1>
        {unreadChat > 0 && (
          <span
            role="status"
            aria-label={`${unreadChat} unread ${unreadChat === 1 ? 'message' : 'messages'}`}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-purple-600 text-base font-semibold text-white tabular-nums"
          >
            {badge}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 md:gap-4">
        <button
          type="button"
          aria-label={hasUnseenNotifications ? 'Notifications, some unseen' : 'Notifications'}
          className="relative grid size-11 place-items-center rounded-full text-purple-800 transition-colors duration-150 ease-out hover:bg-white/40"
        >
          <Bell className="size-6" aria-hidden="true" />
          {hasUnseenNotifications && (
            <span className="absolute top-2 right-2.5 size-2.5 rounded-full bg-danger ring-2 ring-white" />
          )}
        </button>
        <AccountMenu userName={userName ?? currentUser?.name} email={currentUser?.email} />
      </div>
    </header>
  );
}
