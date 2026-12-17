import type { Metadata } from 'next';

import { ScheduleScreen } from '@/features/schedule';

export const metadata: Metadata = { title: 'Schedule' };

export default function SchedulePage() {
  return <ScheduleScreen />;
}
