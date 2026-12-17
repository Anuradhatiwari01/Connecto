import type { Metadata } from 'next';

import { ComingSoon } from '@/components/shell/ComingSoon';

export const metadata: Metadata = { title: 'Profile' };

export default function ProfilePage() {
  return <ComingSoon title="Profile" />;
}
