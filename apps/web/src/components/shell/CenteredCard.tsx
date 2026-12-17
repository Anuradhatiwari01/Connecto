import type { ReactNode } from 'react';

/** A single glass card in the middle of the page, for screens that have no shell around them. */
export function CenteredCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <section className="glass w-full max-w-md rounded-card p-8">
        <h1 className="text-[22px] leading-7 font-bold text-purple-800">{title}</h1>
        <div className="mt-3 space-y-6 text-base leading-6 text-ink">{children}</div>
      </section>
    </main>
  );
}

export const primaryLinkClass =
  'inline-flex min-h-11 items-center rounded-pill bg-[image:var(--grad-primary)] px-6 font-semibold text-white shadow-btn transition-[filter] duration-150 ease-out hover:brightness-110 active:scale-[0.98]';
