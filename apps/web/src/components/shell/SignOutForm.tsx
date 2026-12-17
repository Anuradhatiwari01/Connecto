import type { ReactNode } from 'react';

/**
 * A plain form post, so signing out works even if scripts fail to load, and so another site cannot
 * trigger it (the route also checks the request's origin).
 *
 * Without children it renders an empty form that a button elsewhere can submit through its `form`
 * attribute. The account menu needs that: its items must be real elements that Radix can focus, and
 * its content is unmounted when the menu closes.
 */
export function SignOutForm({
  children,
  className,
  id,
}: {
  children?: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <form method="post" action="/auth/logout" id={id} className={className}>
      {children}
    </form>
  );
}
