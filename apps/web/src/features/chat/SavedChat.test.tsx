import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CurrentUserProvider } from '@/features/auth/current-user';
import { host } from '@/testing/app-render';
import { chatKey } from './use-chat';
import { SavedChat } from './SavedChat';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { get, post: vi.fn() } }));

describe('SavedChat', () => {
  beforeEach(() => {
    get.mockReset();
  });

  // Regression: the call keeps messages sent or received live in the panel, not in the history
  // cache. With the app's 30 second freshness, reading that cache after a call showed an empty chat.
  it('reads the messages from the server, not from what the call left in the cache', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
    client.setQueryData(chatKey('m1'), []);
    get.mockResolvedValue({
      items: [
        {
          id: 'a',
          meetingId: 'm1',
          sender: { id: host.id, name: host.name },
          text: 'Sent during the call',
          createdAt: '2026-04-12T10:31:00.000Z',
        },
      ],
      nextCursor: null,
    });

    render(
      <QueryClientProvider client={client}>
        <CurrentUserProvider user={host}>
          <SavedChat meetingId="m1" />
        </CurrentUserProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Sent during the call')).toBeVisible();
    expect(screen.queryByText(/Nobody sent a message/)).not.toBeInTheDocument();
  });
});
