import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ME_KEY } from '@/features/auth/use-me';
import { ApiError } from '@/lib/api/errors';
import { CreateOrganizationScreen, messageForCreateError } from './CreateOrganizationScreen';

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/features/auth/api', () => ({ api: { post } }));

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <CreateOrganizationScreen />
    </QueryClientProvider>,
  );
  return { client, invalidate };
}

describe('CreateOrganizationScreen', () => {
  beforeEach(() => {
    post.mockReset();
  });

  it('asks for a name with a labelled field and offers sign out', () => {
    renderScreen();

    expect(screen.getByRole('heading', { level: 1, name: 'Welcome to Connecto' })).toBeVisible();
    expect(screen.getByLabelText('Organization name')).toHaveAttribute(
      'autocomplete',
      'organization',
    );
    const signOut = screen.getByRole('button', { name: 'Sign out' });
    const form = signOut.closest('form');
    expect(form).toHaveAttribute('method', 'post');
    expect(form).toHaveAttribute('action', '/auth/logout');
  });

  it('refuses an empty name without calling the API', async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a name for your organization.',
    );
    expect(screen.getByLabelText('Organization name')).toHaveAttribute('aria-invalid', 'true');
    expect(post).not.toHaveBeenCalled();
  });

  it('treats a name of only spaces as empty', async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.type(screen.getByLabelText('Organization name'), '    ');
    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a name');
    expect(post).not.toHaveBeenCalled();
  });

  it('refuses a name over 100 characters', async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.click(screen.getByLabelText('Organization name'));
    await user.paste('x'.repeat(101));
    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('100 characters or fewer');
    expect(post).not.toHaveBeenCalled();
  });

  it('sends the trimmed name and stores the new profile', async () => {
    const me = { user: { id: 'u1' }, organization: { id: 'o1', name: 'Riverside' } };
    post.mockResolvedValue(me);
    const user = userEvent.setup();
    const { client } = renderScreen();

    await user.type(screen.getByLabelText('Organization name'), '  Riverside  ');
    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    expect(post).toHaveBeenCalledWith('/organizations', { name: 'Riverside' });
    await vi.waitFor(() => expect(client.getQueryData(ME_KEY)).toEqual(me));
  });

  it('disables the button while the request is in flight, so it cannot be sent twice', async () => {
    post.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderScreen();

    await user.type(screen.getByLabelText('Organization name'), 'Riverside');
    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    const busy = await screen.findByRole('button', { name: 'Creating...' });
    expect(busy).toBeDisabled();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('explains an unverified email on a 403 and keeps what was typed', async () => {
    post.mockRejectedValue(new ApiError(403, 'raw server text'));
    const user = userEvent.setup();
    renderScreen();

    await user.type(screen.getByLabelText('Organization name'), 'Riverside');
    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/email address is not verified/i);
    expect(alert).not.toHaveTextContent('raw server text');
    expect(screen.getByLabelText('Organization name')).toHaveValue('Riverside');
  });

  it('reloads the profile on a 409, because the person already belongs to an organization', async () => {
    post.mockRejectedValue(new ApiError(409, 'conflict'));
    const user = userEvent.setup();
    const { invalidate } = renderScreen();

    await user.type(screen.getByLabelText('Organization name'), 'Riverside');
    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /already belong to an organization/i,
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ME_KEY });
  });

  it('shows the server message for a 400', async () => {
    post.mockRejectedValue(new ApiError(400, 'name must be shorter'));
    const user = userEvent.setup();
    renderScreen();

    await user.type(screen.getByLabelText('Organization name'), 'Riverside');
    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('name must be shorter');
  });
});

describe('messageForCreateError', () => {
  it('passes on the connection message, and hides everything else behind a generic one', () => {
    expect(messageForCreateError(new ApiError(0, 'Could not reach the server.'))).toBe(
      'Could not reach the server.',
    );
    expect(messageForCreateError(new ApiError(500, 'stack trace'))).toBe(
      'Something went wrong. Try again.',
    );
    expect(messageForCreateError(new Error('boom'))).toBe('Something went wrong. Try again.');
    expect(messageForCreateError(undefined)).toBe('Something went wrong. Try again.');
  });
});
