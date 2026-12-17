import type { Metadata } from 'next';

import { CenteredCard, primaryLinkClass } from '@/components/shell/CenteredCard';

export const metadata: Metadata = { title: 'Sign in problem' };

// Fixed texts keyed by a short reason, so nothing from the URL is ever shown on the page.
const MESSAGES = {
  denied: 'Sign in was cancelled. You can try again whenever you are ready.',
  unavailable: 'Sign in is not available right now. Wait a moment and try again.',
  failed: 'We could not finish signing you in. Try again.',
} as const;

export default async function SignInProblemPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const message = MESSAGES[reason as keyof typeof MESSAGES] ?? MESSAGES.failed;
  return (
    <CenteredCard title="We could not sign you in">
      <p role="alert">{message}</p>
      <a href="/auth/login" className={primaryLinkClass}>
        Try again
      </a>
    </CenteredCard>
  );
}
