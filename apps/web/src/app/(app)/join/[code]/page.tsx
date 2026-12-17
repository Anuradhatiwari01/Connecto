import type { Metadata } from 'next';

import { JoinScreen } from '@/features/meetings/JoinScreen';

export const metadata: Metadata = { title: 'Join' };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <JoinScreen code={code} />;
}
