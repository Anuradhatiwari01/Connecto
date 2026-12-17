'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { cn } from '@/lib/utils';
import { NavItem } from './NavItem';
import { footerNav, isActive, primaryNav } from './nav';

/**
 * Solid purple, never glass. A full height column at 1100 px and up (icons only below 1440 px),
 * and a tab bar along the bottom of the screen below that. Support and FAQ have no room in the
 * tab bar, so they move into the account menu there.
 */
export function Sidebar() {
  const pathname = usePathname();
  return (
    <div
      className={cn(
        'order-last flex shrink-0 bg-[image:var(--grad-sidebar)] text-white',
        'pb-[env(safe-area-inset-bottom)]',
        'lg:order-first lg:w-[var(--sidebar-width-collapsed)] lg:flex-col lg:rounded-card lg:pb-0',
        'lg:shadow-[inset_-1px_0_0_rgba(255,255,255,0.18)] xl:w-[var(--sidebar-width)]',
      )}
    >
      <Link
        href="/"
        aria-label="Connecto home"
        className="hidden h-24 shrink-0 items-center justify-center text-[30px] leading-9 font-semibold text-white focus-visible:outline-white lg:flex"
      >
        <span className="xl:hidden" aria-hidden="true">
          C
        </span>
        <span className="hidden xl:inline">Connecto</span>
      </Link>

      <div className="mx-4 hidden h-px bg-white/12 lg:block" />

      <nav
        aria-label="Main"
        className="flex flex-1 items-stretch gap-1 px-2 py-1 lg:flex-none lg:flex-col lg:gap-2 lg:px-3 lg:py-5 xl:px-[18px]"
      >
        {primaryNav.map((entry) => (
          <NavItem key={entry.href} entry={entry} active={isActive(entry.href, pathname)} />
        ))}
      </nav>

      <div className="mx-4 mt-auto hidden h-px bg-white/12 lg:block" />

      <nav aria-label="Help" className="hidden flex-col gap-2 px-3 py-5 lg:flex xl:px-[18px]">
        {footerNav.map((entry) => (
          <NavItem key={entry.href} entry={entry} active={isActive(entry.href, pathname)} />
        ))}
      </nav>
    </div>
  );
}
