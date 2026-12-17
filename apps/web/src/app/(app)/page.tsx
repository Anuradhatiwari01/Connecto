import type { Metadata } from 'next';

import { MeetingsHome } from '@/features/meetings/MeetingsHome';

export const metadata: Metadata = { title: 'Home' };

export default function HomePage() {
  return <MeetingsHome />;
}
