'use client';

import Link from 'next/link';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { NavEntry } from './nav';

/**
 * One sidebar entry. The label is always in the page for screen readers. When the sidebar is
 * reduced to icons (1100 to 1439 px) it is hidden from view and shown in a tooltip instead.
 */
export function NavItem({ entry, active }: { entry: NavEntry; active: boolean }) {
  const Icon = entry.icon;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          href={entry.href}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex items-center rounded-tile text-white transition-colors duration-150 ease-out',
            'hover:bg-white/10 active:bg-white/15 focus-visible:outline-white',
            // Bottom tab bar below 1100 px.
            'min-h-14 flex-1 flex-col justify-center gap-1 px-1 py-2',
            // Icons only from 1100 px, icon and label from 1440 px.
            'lg:h-14 lg:flex-none lg:justify-center lg:p-0 xl:flex-row xl:justify-start xl:gap-4 xl:px-4',
            active &&
              'bg-[image:var(--grad-nav-active)] shadow-btn hover:bg-[image:var(--grad-nav-active)]',
          )}
        >
          <Icon className="size-6 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="text-xs font-medium lg:sr-only xl:not-sr-only xl:text-[17px] xl:leading-6">
            {entry.label}
          </span>
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right" className="max-lg:hidden xl:hidden">
        {entry.label}
      </TooltipContent>
    </Tooltip>
  );
}
