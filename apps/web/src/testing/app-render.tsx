import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';

import { CurrentUserProvider } from '@/features/auth/current-user';
import type { CurrentUser } from '@/features/auth/types';
import type { Meeting } from '@/features/meetings/types';

export const host: CurrentUser = {
  id: 'u1',
  email: 'alice@example.com',
  name: 'Alice Example',
  timezone: 'UTC',
  role: 'host',
  createdAt: '2026-01-01T00:00:00.000Z',
};

/** Renders inside the providers the app gives every page: query client and signed-in user. */
export function renderApp(ui: ReactElement, { user = host }: { user?: CurrentUser } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={client}>
      <CurrentUserProvider user={user}>{ui}</CurrentUserProvider>
    </QueryClientProvider>,
  );
  return { client, ...result };
}

let counter = 0;

export function makeMeeting(overrides: Partial<Meeting> = {}): Meeting {
  counter += 1;
  return {
    id: `m${counter}`,
    title: `Consultation ${counter}`,
    joinCode: 'k3mq-x7dp-2wzn-hb4a',
    joinUrl: 'http://localhost:3000/join/k3mq-x7dp-2wzn-hb4a',
    scheduledAt: '2999-04-12T12:00:00.000Z',
    status: 'scheduled',
    isHost: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    startedAt: null,
    endedAt: null,
    durationSeconds: null,
    waitingRoomEnabled: false,
    participants: [],
    ...overrides,
  };
}
