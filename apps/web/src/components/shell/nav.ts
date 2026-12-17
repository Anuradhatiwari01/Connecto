import {
  CalendarDays,
  CircleHelp,
  Headphones,
  House,
  type LucideIcon,
  MessageSquareText,
  Settings,
  User,
} from 'lucide-react';

export interface NavEntry {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Order and icons from DESIGN.md section 5.1. */
export const primaryNav: readonly NavEntry[] = [
  { href: '/', label: 'Home', icon: House },
  { href: '/schedule', label: 'Schedule', icon: CalendarDays },
  { href: '/chat', label: 'Chat', icon: MessageSquareText },
  { href: '/settings', label: 'Settings', icon: Settings },
  { href: '/profile', label: 'Profile', icon: User },
];

export const footerNav: readonly NavEntry[] = [
  { href: '/support', label: 'Support', icon: Headphones },
  { href: '/faq', label: 'FAQ', icon: CircleHelp },
];

const allNav = [...primaryNav, ...footerNav];

/** Home matches only itself. Every other entry also matches the pages beneath it. */
export function isActive(href: string, pathname: string): boolean {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

/** Pages that are not in the navigation but still need a title. */
const otherTitles: readonly { href: string; label: string }[] = [
  { href: '/history', label: 'History' },
];

/** The page title shown in the top bar. */
export function titleFor(pathname: string): string {
  return (
    [...allNav, ...otherTitles].find((entry) => isActive(entry.href, pathname))?.label ?? 'Connecto'
  );
}
