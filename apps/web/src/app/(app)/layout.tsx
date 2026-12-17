import type { ReactNode } from 'react';

import { AppShell } from '@/components/shell/AppShell';
import { SessionGate } from '@/features/auth/SessionGate';
import { Providers } from '../providers';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <SessionGate>
        <AppShell>{children}</AppShell>
      </SessionGate>
    </Providers>
  );
}
