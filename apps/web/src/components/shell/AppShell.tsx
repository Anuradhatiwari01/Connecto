import type { ReactNode } from 'react';

import { TooltipProvider } from '@/components/ui/tooltip';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

/**
 * The frame around every signed-in page, from DESIGN.md section 4: a rounded glass shell holding
 * the sidebar and, beside it, the top bar above the page content. Below 768 px the shell fills
 * the screen and the sidebar becomes a tab bar.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider delayDuration={300}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-pill focus:bg-purple-800 focus:px-5 focus:py-3 focus:font-semibold focus:text-white focus-visible:outline-white"
      >
        Skip to main content
      </a>
      <div className="md:p-4 lg:p-[var(--shell-margin)]">
        <div className="flex h-dvh flex-col overflow-hidden md:h-[calc(100dvh-2rem)] md:rounded-shell md:glass-shell lg:h-[calc(100dvh-2*var(--shell-margin))] lg:flex-row lg:gap-3 lg:p-3">
          <Sidebar />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <TopBar />
            <main
              id="main"
              tabIndex={-1}
              className="min-h-0 flex-1 overflow-y-auto p-5 outline-none md:p-7"
            >
              {children}
            </main>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
