import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { useCurrentUser } from './current-user';
import { SessionGate } from './SessionGate';
import type { Me } from './types';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('./api', () => ({ api: { get, post } }));

const alice: NonNullable<Me['user']> = {
  id: 'u1',
  email: 'alice@example.com',
  name: 'Alice Example',
  timezone: 'UTC',
  role: 'org_admin',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function Child() {
  const user = useCurrentUser();
  return <p>App for {user?.name}</p>;
}

function renderGate() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SessionGate>
        <Child />
      </SessionGate>
    </QueryClientProvider>,
  );
}

describe('SessionGate', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it('says it is loading while the profile is fetched', () => {
    get.mockReturnValue(new Promise(() => {}));
    renderGate();

    expect(screen.getByRole('status')).toHaveTextContent('Loading your account');
    expect(screen.queryByText(/App for/)).not.toBeInTheDocument();
  });

  it('shows the app, with the current user available, once the account exists', async () => {
    get.mockResolvedValue({ user: alice, organization: { id: 'o1', name: 'Riverside' } });
    renderGate();

    expect(await screen.findByText('App for Alice Example')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/me', expect.objectContaining({ signal: expect.anything() }));
  });

  it('shows the create-organization screen, and not the app, when there is no account', async () => {
    get.mockResolvedValue({ user: null, organization: null });
    renderGate();

    expect(await screen.findByRole('heading', { name: 'Welcome to Connecto' })).toBeInTheDocument();
    expect(screen.getByLabelText('Organization name')).toBeInTheDocument();
    expect(screen.queryByText(/App for/)).not.toBeInTheDocument();
  });

  it('shows the app after the organization is created', async () => {
    get.mockResolvedValue({ user: null, organization: null });
    post.mockResolvedValue({ user: alice, organization: { id: 'o1', name: 'Riverside' } });
    const user = userEvent.setup();
    renderGate();

    await user.type(await screen.findByLabelText('Organization name'), 'Riverside');
    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    expect(await screen.findByText('App for Alice Example')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/organizations', { name: 'Riverside' });
  });

  it('offers a retry when the profile cannot be loaded, and recovers', async () => {
    get.mockRejectedValueOnce(new ApiError(503, 'The service is unavailable.'));
    get.mockResolvedValueOnce({ user: alice, organization: { id: 'o1', name: 'Riverside' } });
    const user = userEvent.setup();
    renderGate();

    expect(await screen.findByRole('alert')).toHaveTextContent('The service is unavailable.');
    expect(screen.queryByText(/App for/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('App for Alice Example')).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('uses a generic message for an error that is not an ApiError', async () => {
    get.mockRejectedValue(new Error('internal detail'));
    renderGate();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong. Try again.');
    expect(alert).not.toHaveTextContent('internal detail');
  });

  it('shows a signing-in note, without a retry button, when the session is over', async () => {
    get.mockRejectedValue(new ApiError(401, 'Your session has ended. Sign in again.'));
    renderGate();

    expect(await screen.findByText(/Taking you to sign in/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});
