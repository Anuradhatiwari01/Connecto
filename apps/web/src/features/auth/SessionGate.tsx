'use client';

import type { ReactNode } from 'react';

import { CenteredCard } from '@/components/shell/CenteredCard';
import { CreateOrganizationScreen } from '@/features/organizations/CreateOrganizationScreen';
import { ApiError } from '@/lib/api/errors';
import { CurrentUserProvider } from './current-user';
import { useMe } from './use-me';

/**
 * Decides what a signed-in person sees: the app, or the screen to create an organization when
 * they have none. If the session is over the API client is already sending them to sign in.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const { data, error, isPending, refetch, isFetching } = useMe();

  if (isPending) {
    return (
      <CenteredCard title="Connecto">
        <p role="status">Loading your account...</p>
      </CenteredCard>
    );
  }

  if (error || !data) {
    if (error instanceof ApiError && error.isUnauthenticated) {
      return (
        <CenteredCard title="Signing you in">
          <p role="status">Taking you to sign in...</p>
        </CenteredCard>
      );
    }
    return (
      <CenteredCard title="We could not load your account">
        <p role="alert">
          {error instanceof ApiError ? error.message : 'Something went wrong. Try again.'}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex min-h-11 items-center rounded-pill bg-[image:var(--grad-primary)] px-6 font-semibold text-white shadow-btn disabled:opacity-50"
        >
          Try again
        </button>
      </CenteredCard>
    );
  }

  if (!data.user) return <CreateOrganizationScreen />;
  return <CurrentUserProvider user={data.user}>{children}</CurrentUserProvider>;
}
