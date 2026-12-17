import type { Metadata } from 'next';

import { CallScreen } from '@/features/call/CallScreen';

export const metadata: Metadata = { title: 'Consultation' };

export default async function CallPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <CallScreen code={code} />;
}
