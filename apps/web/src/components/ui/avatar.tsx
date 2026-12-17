import { User } from 'lucide-react';

import { cn } from '@/lib/utils';

/** Up to two initials, or null when there is no name to take them from. */
export function initialsOf(name: string | undefined): string | null {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0) return null;
  const letters = [parts[0], parts.length > 1 ? parts.at(-1) : undefined]
    .map((part) => (part ? Array.from(part)[0] : ''))
    .join('');
  return letters.toUpperCase();
}

const SIZES = { sm: 'size-8 text-xs', md: 'size-14 text-lg' } as const;

/**
 * A round avatar with a white ring. With no photo it shows initials on the purple gradient, or a
 * person icon when there is no name yet. Decorative: the name is announced where it is shown.
 */
export function Avatar({
  name,
  size = 'md',
  className,
}: {
  name?: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const initials = initialsOf(name);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center rounded-full bg-[image:var(--grad-primary)] font-semibold text-white shadow-tile',
        size === 'md' ? 'ring-[3px] ring-white' : 'ring-2 ring-white',
        SIZES[size],
        className,
      )}
    >
      {initials ?? <User className="size-1/2" />}
    </span>
  );
}
