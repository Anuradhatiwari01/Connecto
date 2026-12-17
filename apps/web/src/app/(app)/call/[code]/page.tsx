import type { Metadata } from 'next';

import { CallPlaceholder } from '@/features/call/CallPlaceholder';

export const metadata: Metadata = { title: 'Consultation' };

export default async function CallPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <CallPlaceholder code={code} />;
}
