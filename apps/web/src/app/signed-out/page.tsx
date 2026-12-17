import type { Metadata } from 'next';

import { CenteredCard, primaryLinkClass } from '@/components/shell/CenteredCard';

export const metadata: Metadata = { title: 'Signed out' };

export default function SignedOutPage() {
  return (
    <CenteredCard title="You have signed out">
      <p>Your session has ended on this device.</p>
      <a href="/auth/login" className={primaryLinkClass}>
        Sign in again
      </a>
    </CenteredCard>
  );
}
