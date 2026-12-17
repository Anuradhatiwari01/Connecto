import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { Providers } from '../../providers';

// The address holds the invite token. Keep it out of search results and out of the Referer header.
export const metadata: Metadata = {
  title: 'Join a consultation',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/**
 * The frame for a guest: no sidebar, no history, no account menu, because a guest has none of
 * those. It sits outside the signed-in route group, so it is never behind the sign in.
 */
export default function GuestLayout({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <div className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-6 p-4 md:p-8">
        <header>
          <h1 className="text-[22px] leading-7 font-bold text-purple-800">Connecto</h1>
        </header>
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </Providers>
  );
}
