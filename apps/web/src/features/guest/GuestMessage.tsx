import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * A page of its own for something a guest needs to know: the link does not work, the call is over.
 * It says what happened and what to do next, and offers no way into the app, because a guest has none.
 */
export function GuestMessage({
  title,
  message,
  alert = false,
  children,
}: {
  title: string;
  message: string;
  /** An error, announced at once. Otherwise it is a calm status. */
  alert?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="glass max-w-2xl space-y-4 rounded-card p-6 md:p-8">
      <h2 className="flex items-center gap-3 text-[22px] leading-7 font-bold text-purple-800">
        {alert && <CircleAlert className="size-6 shrink-0" aria-hidden="true" />}
        {title}
      </h2>
      <p role={alert ? 'alert' : undefined} className="text-base text-ink">
        {message}
      </p>
      {children && <div className="flex flex-wrap gap-3">{children}</div>}
    </section>
  );
}
