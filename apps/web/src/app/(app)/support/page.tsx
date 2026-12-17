import type { Metadata } from 'next';

import { ComingSoon } from '@/components/shell/ComingSoon';

export const metadata: Metadata = { title: 'Support' };

export default function SupportPage() {
  return <ComingSoon title="Support" />;
}
