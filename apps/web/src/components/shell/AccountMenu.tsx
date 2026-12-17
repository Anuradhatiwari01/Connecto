'use client';

import { ChevronDown } from 'lucide-react';
import Link from 'next/link';

import { Avatar } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { footerNav } from './nav';

const accountLinks = [
  { href: '/profile', label: 'Profile' },
  { href: '/settings', label: 'Settings' },
] as const;

/**
 * The avatar and caret in the top bar. Below 1100 px the sidebar is a tab bar with no room for
 * Support and FAQ, so they are listed here instead.
 */
export function AccountMenu({ userName }: { userName?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className="flex min-h-11 items-center gap-1 rounded-pill p-1 text-purple-800"
      >
        <Avatar name={userName} />
        <ChevronDown className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {accountLinks.map(({ href, label }) => (
          <DropdownMenuItem key={href} asChild>
            <Link href={href}>{label}</Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="lg:hidden" />
        {footerNav.map(({ href, label }) => (
          <DropdownMenuItem key={href} asChild className="lg:hidden">
            <Link href={href}>{label}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
