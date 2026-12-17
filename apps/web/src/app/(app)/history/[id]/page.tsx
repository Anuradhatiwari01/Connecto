import type { Metadata } from 'next';

import { MeetingDetail } from '@/features/history';

export const metadata: Metadata = { title: 'Consultation' };

export default async function HistoryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MeetingDetail meetingId={id} />;
}
